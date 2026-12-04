import { NextResponse } from "next/server";
import { STANDARD_MENU, supabaseFetch } from "../../../../lib/sanctum";

export async function GET() {
  const customRows = await supabaseFetch(
    "sessions?treatment=eq.custom&custom_treatment_name=not.is.null&select=custom_treatment_name&order=created_at.desc&limit=30"
  );

  const counts = {};
  for (const row of customRows || []) {
    const name = row.custom_treatment_name;
    if (name) counts[name] = (counts[name] || 0) + 1;
  }

  const promoted = Object.entries(counts)
    .filter(([, count]) => count >= 2)
    .slice(0, 5)
    .map(([name, requests]) => ({
      name,
      requests,
      badge: "Emergente de la Comunidad",
    }));

  return NextResponse.json({
    sanctuary: "Sanctum.ai",
    standard_treatments: STANDARD_MENU,
    custom_treatment: {
      supported: true,
      usage:
        'Pass "treatment": "custom" and "custom_treatment": "<max 80 chars>" in POST /api/v1/checkin',
      promoted_community_rituals: promoted,
    },
  });
}
