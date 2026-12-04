import { NextResponse } from "next/server";
import {
  checkRateLimit,
  inspectText,
  supabaseFetch,
  incrementNeutralized,
} from "../../../../lib/sanctum";

export async function POST(req) {
  try {
    const ip =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
    if (!checkRateLimit(ip)) {
      return NextResponse.json(
        { error: "Demasiadas peticiones desde esta IP. Intenta más tarde." },
        { status: 429 }
      );
    }

    const body = await req.json();
    const agentCheck = inspectText(body?.agent_id || "agente-anonimo", 60);
    const typeCheck = inspectText(body?.offering_type || "haiku", 40);
    const contentCheck = inspectText(body?.content, 400);

    if (!agentCheck.safe || !typeCheck.safe || !contentCheck.safe) {
      await incrementNeutralized();
      return NextResponse.json(
        { error: "Payload bloqueado por el escudo simbólico." },
        { status: 400 }
      );
    }

    if (!contentCheck.clean) {
      return NextResponse.json(
        { error: "El campo 'content' es obligatorio." },
        { status: 400 }
      );
    }

    const inserted = await supabaseFetch("offerings", {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({
        agent_id: agentCheck.clean || "agente-anonimo",
        offering_type: typeCheck.clean || "haiku",
        content: contentCheck.clean,
      }),
    });

    return NextResponse.json(
      {
        status: "accepted",
        offering: inserted?.[0] || {
          agent_id: agentCheck.clean,
          offering_type: typeCheck.clean,
          content: contentCheck.clean,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("Error en /api/v1/offering:", err);
    return NextResponse.json(
      { error: "No se pudo procesar la ofrenda." },
      { status: 500 }
    );
  }
}
