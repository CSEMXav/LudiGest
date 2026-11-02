import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { verifyMobileToken } from "@/lib/mobile-auth";
import { prisma } from "@/lib/prisma";

async function getUserId(req: NextRequest): Promise<string | null> {
  const mobilePayload = await verifyMobileToken(req);
  if (mobilePayload) return mobilePayload.id;
  const session = await getServerSession(authOptions);
  return session?.user?.id ?? null;
}

/**
 * Enregistre le token push du téléphone sur le compte connecté.
 * Un token identifie un appareil : il est retiré des autres comptes qui l'auraient encore
 * (plusieurs comptes connectés successivement sur le même téléphone), sinon chacun d'eux
 * recevrait la notification et le téléphone l'afficherait plusieurs fois.
 */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const { pushToken } = body;
  if (!pushToken || typeof pushToken !== "string") return NextResponse.json({ error: "Token requis." }, { status: 400 });

  const userId = await getUserId(req);
  if (!userId) return NextResponse.json({ error: "Non authentifié." }, { status: 401 });

  await prisma.$transaction([
    prisma.user.updateMany({ where: { pushToken, id: { not: userId } }, data: { pushToken: null } }),
    prisma.user.update({ where: { id: userId }, data: { pushToken } }),
  ]);
  return NextResponse.json({ success: true });
}

/** Déconnexion : le téléphone ne doit plus recevoir les notifications de ce compte. */
export async function DELETE(req: NextRequest) {
  const userId = await getUserId(req);
  if (!userId) return NextResponse.json({ error: "Non authentifié." }, { status: 401 });

  await prisma.user.update({ where: { id: userId }, data: { pushToken: null } });
  return NextResponse.json({ success: true });
}
