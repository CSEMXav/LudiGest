import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { verifyMobileToken } from "@/lib/mobile-auth";
import { searchBGG, getGameDetails } from "@/lib/bgg";
import { ensureFrenchSummary, translateToFrench } from "@/lib/translate";

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  // Session web (NextAuth) ou jeton Bearer de l'application mobile
  const session = await getServerSession(authOptions);
  const user = session?.user ?? (await verifyMobileToken(req));
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Accès refusé" }, { status: 403 });
  }

  const game = await prisma.game.findUnique({ where: { id: params.id } });
  if (!game) return NextResponse.json({ error: "Jeu introuvable" }, { status: 404 });

  let bggId = game.bggId ?? null;

  if (!bggId) {
    const results = await searchBGG(game.name);
    if (results.length === 0) {
      return NextResponse.json(
        { error: "Jeu non trouvé automatiquement. Entrez l'ID BGG manuellement via ✏ Modifier (visible dans l'URL boardgamegeek.com/boardgame/XXXXX/...)." },
        { status: 404 }
      );
    }
    bggId = results[0].bggId;
  }

  const details = await getGameDetails(bggId);
  if (!details) {
    return NextResponse.json({ error: "Impossible de récupérer les détails BGG." }, { status: 502 });
  }

  const [summaryFr, typeFr] = await Promise.all([
    ensureFrenchSummary(details.summary),
    details.type ? translateToFrench(details.type) : Promise.resolve(game.type),
  ]);

  const updated = await prisma.game.update({
    where: { id: params.id },
    data: {
      bggId:      details.bggId,
      name:       game.name,
      type:       typeFr || details.type || game.type,
      summary:    summaryFr,
      minAge:     details.minAge,
      minPlayers: details.minPlayers,
      maxPlayers: details.maxPlayers,
      duration:   details.duration,
      coverUrl:   details.coverUrl,
      ...(details.barcode && !game.barcode ? { barcode: details.barcode } : {}),
    },
  });

  return NextResponse.json(updated);
}
