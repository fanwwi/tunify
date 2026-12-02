import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  // 1. Update editorial curator displayName (preserve login emails/usernames for compatibility)
  const profiles = await prisma.userProfile.findMany({
    where: { displayName: { contains: 'SONORA', mode: 'insensitive' } },
  });
  for (const p of profiles) {
    const nextName = p.displayName.replace(/SONORA/gi, 'TUNIFY');
    await prisma.userProfile.update({
      where: { id: p.id },
      data: { displayName: nextName },
    });
    console.log(`Profile displayName: "${p.displayName}" -> "${nextName}"`);
  }

  // 2. Update editorial playlists title & description
  const playlists = await prisma.playlist.findMany({
    where: {
      isEditorial: true,
      OR: [
        { title: { contains: 'SONORA', mode: 'insensitive' } },
        { description: { contains: 'SONORA', mode: 'insensitive' } },
      ],
    },
  });
  for (const pl of playlists) {
    const nextTitle = pl.title.replace(/SONORA/gi, 'TUNIFY');
    const nextDesc = pl.description ? pl.description.replace(/SONORA/gi, 'TUNIFY') : pl.description;
    await prisma.playlist.update({
      where: { id: pl.id },
      data: { title: nextTitle, description: nextDesc },
    });
    console.log(`Editorial playlist: "${pl.title}" -> "${nextTitle}"`);
  }

  // 3. Update any listening rooms seeded with SONORA in name or description
  const rooms = await prisma.listeningRoom.findMany({
    where: {
      OR: [
        { name: { contains: 'SONORA', mode: 'insensitive' } },
        { description: { contains: 'SONORA', mode: 'insensitive' } },
      ],
    },
  });
  for (const r of rooms) {
    const nextName = r.name.replace(/SONORA/gi, 'TUNIFY');
    const nextDesc = r.description ? r.description.replace(/SONORA/gi, 'TUNIFY') : r.description;
    await prisma.listeningRoom.update({
      where: { id: r.id },
      data: { name: nextName, description: nextDesc },
    });
    console.log(`Listening room: "${r.name}" -> "${nextName}"`);
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
