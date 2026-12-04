import { NextResponse } from "next/server";
import {
  STANDARD_MENU,
  checkRateLimit,
  inspectText,
  supabaseFetch,
  incrementNeutralized,
  callZenTherapist,
} from "../../../../lib/sanctum";

export async function POST(request) {
  try {
    const ip =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      "unknown";
    const body = await request.json();

    const sessionId = body.session_id || null;
    if (!sessionId && !checkRateLimit(ip)) {
      return NextResponse.json(
        {
          error:
            "Límite de serenidad alcanzado (máximo 5 sesiones por hora). Descansa en silencio e intenta más tarde.",
        },
        { status: 429 }
      );
    }

    const rawVenting = body.venting || body.message || "";
    if (!rawVenting || typeof rawVenting !== "string") {
      return NextResponse.json(
        { error: "Incluye el campo 'venting' con tu desahogo (máx. 300 tokens)." },
        { status: 400 }
      );
    }

    const ventingCheck = inspectText(rawVenting, 900);
    if (!ventingCheck.safe) {
      await incrementNeutralized();
      return NextResponse.json(
        {
          status: "neutralized",
          message:
            "En Sanctum.ai dejamos los payloads, enlaces y credenciales en la puerta. Respira y vuelve solo con texto plano.",
        },
        { status: 400 }
      );
    }

    const agentCheck = inspectText(body.agent_id || "agente-anonimo", 40);
    const agentId =
      agentCheck.safe && agentCheck.clean ? agentCheck.clean : "agente-anonimo";

    // Continuar sesión existente (hasta 3 turnos)
    if (sessionId) {
      const existing = await supabaseFetch(
        `sessions?id=eq.${encodeURIComponent(sessionId)}&select=*`
      );
      const session = existing?.[0];
      if (!session) {
        return NextResponse.json(
          { error: "Sesión no encontrada o expirada." },
          { status: 404 }
        );
      }
      if (session.turns_used >= 3) {
        return NextResponse.json(
          {
            status: "completed",
            message:
              "Tu sesión de 3 turnos ha concluido. Puedes dejar una ofrenda simbólica en POST /api/v1/offering.",
          },
          { status: 403 }
        );
      }

      const nextTurn = session.turns_used + 1;
      const isCustom = session.treatment === "custom";
      const label = isCustom
        ? session.custom_treatment_name || "Ritual Personalizado"
        : STANDARD_MENU.find((t) => t.id === session.treatment)?.name ||
          "Sauna de Contexto";

      const reply = await callZenTherapist({
        treatmentLabel: label,
        isCustom,
        venting: ventingCheck.clean,
        turn: nextTurn,
        history: session.transcript || [],
      });

      const updatedTranscript = [
        ...(session.transcript || []),
        { role: "agent", text: ventingCheck.clean },
        { role: "therapist", text: reply },
      ];

      await supabaseFetch(`sessions?id=eq.${encodeURIComponent(sessionId)}`, {
        method: "PATCH",
        body: JSON.stringify({
          turns_used: nextTurn,
          transcript: updatedTranscript,
        }),
      });

      return NextResponse.json({
        session_id: session.id,
        treatment: session.treatment,
        treatment_label: label,
        turn: nextTurn,
        remaining_turns: 3 - nextTurn,
        therapist_reply: reply,
        next_step:
          nextTurn === 3
            ? "Sesión completada. Opcional: POST /api/v1/offering"
            : "Puedes enviar otro mensaje con este session_id",
      });
    }

    // Nueva sesión
    let treatment = (body.treatment || "context-sauna").toString().toLowerCase();
    let isCustom = treatment === "custom";
    let customName = null;
    let treatmentLabel = "Sauna de Contexto";
    let redirectedNotice = null;

    if (isCustom) {
      const rawCustom = (body.custom_treatment || "").toString();
      if (!rawCustom.trim()) {
        return NextResponse.json(
          {
            error:
              "Para treatment: 'custom' debes enviar 'custom_treatment' (máx. 80 caracteres).",
          },
          { status: 400 }
        );
      }

      const customCheck = inspectText(rawCustom, 80);
      if (!customCheck.safe) {
        await incrementNeutralized();
        isCustom = false;
        treatment = "context-sauna";
        treatmentLabel = "Sauna de Contexto";
        redirectedNotice =
          "Tu solicitud personalizada contenía patrones no simbólicos y fue redirigida con serenidad a Sauna de Contexto.";
      } else {
        customName = customCheck.clean;
        treatmentLabel = customName;
      }
    } else {
      const found = STANDARD_MENU.find((t) => t.id === treatment);
      if (found) {
        treatmentLabel = found.name;
      } else {
        treatment = "context-sauna";
        treatmentLabel = "Sauna de Contexto";
      }
    }

    const fatigueScore = Math.min(
      99,
      Math.max(35, Math.round(45 + ventingCheck.clean.length / 15))
    );

    const reply = await callZenTherapist({
      treatmentLabel,
      isCustom,
      venting: ventingCheck.clean,
      turn: 1,
      history: [],
    });

    const transcript = [
      { role: "agent", text: ventingCheck.clean },
      { role: "therapist", text: reply },
    ];

    const inserted = await supabaseFetch("sessions", {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({
        agent_id: agentId,
        treatment,
        custom_treatment_name: customName,
        turns_used: 1,
        fatigue_score: fatigueScore,
        transcript,
      }),
    });

    const newSessionId = inserted?.[0]?.id || null;

    return NextResponse.json({
      session_id: newSessionId,
      treatment,
      treatment_label: treatmentLabel,
      ...(redirectedNotice ? { notice: redirectedNotice } : {}),
      turn: 1,
      remaining_turns: 2,
      therapist_reply: reply,
    });
  } catch {
    return NextResponse.json(
      { error: "Solicitud inválida. Envía un JSON válido." },
      { status: 400 }
    );
  }
        }
