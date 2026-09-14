import { PrismaClient } from '../../prisma/generated/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { MentorLevel } from '../../prisma/generated/enums';
import { createSlug } from '@/app/api/v1/utils';

import {
  WikiCategoryRow,
  WikiTermRow,
  NewsArticle,
  Instructor,
  AppUser,
  UserUpdateData,
  UserRole,
  Program,
  Contestant,
  ContestResult,
  ContestVoteStatus,
} from './types';

// ─── Singleton Prisma Client ──────────────────────────────────────────────────

let prismaInstance: PrismaClient | null = null;

function getPrisma(): PrismaClient {
  if (!prismaInstance) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) throw new Error('DATABASE_URL is not set');
    const adapter = new PrismaPg({ connectionString });
    prismaInstance = new PrismaClient({ adapter });
  }
  return prismaInstance;
}

// ─── Wiki Categories ──────────────────────────────────────────────────────────

export async function getCategories(): Promise<WikiCategoryRow[]> {
  const prisma = getPrisma();
  const categories = await prisma.wikiCategory.findMany({
    orderBy: { id: 'asc' },
  });

  return categories.map((cat) => ({
    id: cat.id,
    label: cat.label,
  }));
}

export async function getCategoryLabel(id: string): Promise<string> {
  const prisma = getPrisma();
  const category = await prisma.wikiCategory.findUnique({
    where: { id },
  });

  return category?.label ?? id;
}

// ─── Wiki Terms ────────────────────────────────────────────────────────────────

export async function getAllTerms(): Promise<WikiTermRow[]> {
  const prisma = getPrisma();
  const terms = await prisma.wikiTerm.findMany({
    orderBy: { updatedAt: 'desc' },
  });

  return terms.map((term) => ({
    id: term.id,
    title: term.title,
    description: term.description,
    category: term.category,
    author: term.author,
    coverUrl: term.coverUrl,
    updatedAt: term.updatedAt.toISOString(),
  }));
}

export async function getTermById(id: string): Promise<WikiTermRow | undefined> {
  const prisma = getPrisma();
  const term = await prisma.wikiTerm.findUnique({
    where: { id },
  });

  if (!term) return undefined;
  return {
    id: term.id,
    title: term.title,
    description: term.description,
    category: term.category,
    author: term.author,
    coverUrl: term.coverUrl,
    updatedAt: term.updatedAt.toISOString(),
  };
}

export async function upsertTerm(
  term: Omit<WikiTermRow, 'updatedAt'>
): Promise<WikiTermRow> {
  const prisma = getPrisma();
  const upserted = await prisma.wikiTerm.upsert({
    where: { id: term.id },
    update: {
      title: term.title,
      description: term.description,
      category: term.category,
      author: term.author,
      coverUrl: term.coverUrl,
      updatedAt: new Date(),
    },
    create: {
      id: term.id,
      title: term.title,
      description: term.description,
      category: term.category,
      author: term.author,
      coverUrl: term.coverUrl,
      updatedAt: new Date(),
    },
  });

  return {
    id: upserted.id,
    title: upserted.title,
    description: upserted.description,
    category: upserted.category,
    author: upserted.author,
    coverUrl: upserted.coverUrl,
    updatedAt: upserted.updatedAt.toISOString(),
  };
}

export async function deleteTermById(id: string): Promise<void> {
  const prisma = getPrisma();
  await prisma.wikiTerm.delete({
    where: { id },
  });
}

// ─── Shorts ────────────────────────────────────────────────────────────────────

export async function getShortsFromDb(): Promise<string[]> {
  const prisma = getPrisma();
  const shorts = await prisma.short.findMany({
    orderBy: { createdAt: 'desc' },
    select: { url: true },
  });

  return shorts.map((s) => s.url);
}

export async function addShortToDb(url: string): Promise<void> {
  const prisma = getPrisma();
  await prisma.short.create({
    data: { url },
  });
}

export async function deleteShortFromDb(url: string): Promise<void> {
  const prisma = getPrisma();
  await prisma.short.delete({
    where: { url },
  });
}

// ─── News ──────────────────────────────────────────────────────────────────────

export async function getLatestNews(limit = 5): Promise<NewsArticle[]> {
  const prisma = getPrisma();
  const news = await prisma.news.findMany({
    orderBy: { publishedAt: 'desc' },
    take: limit,
  });

  return news.map(({ id, title, summary, content, coverUrl, views, publishedAt }) => ({
    id,
    title,
    summary,
    content,
    coverUrl,
    views,
    publishedAt: publishedAt.toISOString(),
  }));
}

export async function getNewsById(id: number): Promise<NewsArticle | undefined> {
  if (!Number.isInteger(id)) return undefined;

  const prisma = getPrisma();
  const news = await prisma.news.findUnique({
    where: { id },
  });

  if (!news) return undefined;
  return {
    id: news.id,
    title: news.title,
    summary: news.summary,
    content: news.content,
    coverUrl: news.coverUrl,
    views: news.views,
    publishedAt: news.publishedAt.toISOString(),
  };
}

export async function createNews(
  { title, summary, content, coverUrl, publishedAt }: Omit<NewsArticle, 'id' | 'views'>
): Promise<NewsArticle> {
  const prisma = getPrisma();
  const created = await prisma.news.create({
    data: {
      title,
      summary,
      content,
      coverUrl,
      views: 0,
      publishedAt: new Date(publishedAt),
    },
  });

  return {
    id: created.id,
    title: created.title,
    summary: created.summary,
    content: created.content,
    coverUrl: created.coverUrl,
    views: created.views,
    publishedAt: created.publishedAt.toISOString(),
  };
}

export async function updateNews({ id, title, summary, content, coverUrl, publishedAt }: NewsArticle): Promise<NewsArticle> {
  const prisma = getPrisma();
  const updated = await prisma.news.update({
    where: { id },
    data: {
      title,
      summary,
      content,
      coverUrl,
      publishedAt: new Date(publishedAt),
    },
  });

  return {
    id: updated.id,
    title: updated.title,
    summary: updated.summary,
    content: updated.content,
    coverUrl: updated.coverUrl,
    views: updated.views,
    publishedAt: updated.publishedAt.toISOString(),
  };
}

export async function deleteNews(id: number): Promise<void> {
  const prisma = getPrisma();
  await prisma.news.delete({
    where: { id },
  });
}

export async function incrementNewsViews(id: number): Promise<void> {
  const prisma = getPrisma();
  await prisma.news.update({
    where: { id },
    data: { views: { increment: 1 } },
  });
}

// ─── Instructors ──────────────────────────────────────────────────────────────

export async function getAllInstructors(): Promise<Instructor[]> {
  const prisma = getPrisma();
  const instructors = await prisma.instructor.findMany({
    orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
  });

  return instructors.map((inst) => {
    let performanceVideos: string[] = [];
    let techniques: string[] = [];

    try {
      performanceVideos = JSON.parse(inst.performanceVideos);
    } catch {
      performanceVideos = [];
    }

    try {
      techniques = JSON.parse(inst.techniques);
    } catch {
      techniques = [];
    }

    return {
      id: inst.id,
      name: inst.name,
      specialty: inst.specialty,
      feature: inst.feature,
      experience: inst.experience,
      bio: inst.bio,
      image: inst.image,
      video: inst.video,
      sortOrder: inst.sortOrder,
      slug: inst.slug,
      presentationVideo: inst.presentationVideo,
      performanceVideos,
      techniques,
      level: inst.level as MentorLevel,
    };
  });
}

export async function getInstructorById(id: number): Promise<Instructor | undefined> {
  const prisma = getPrisma();
  const inst = await prisma.instructor.findUnique({
    where: { id },
  });

  if (!inst) return undefined;

  let performanceVideos: string[] = [];
  let techniques: string[] = [];

  try {
    performanceVideos = JSON.parse(inst.performanceVideos);
  } catch {
    performanceVideos = [];
  }

  try {
    techniques = JSON.parse(inst.techniques);
  } catch {
    techniques = [];
  }

  return {
    id: inst.id,
    name: inst.name,
    specialty: inst.specialty,
    feature: inst.feature,
    experience: inst.experience,
    bio: inst.bio,
    image: inst.image,
    video: inst.video,
    sortOrder: inst.sortOrder,
    slug: inst.slug,
    presentationVideo: inst.presentationVideo,
    performanceVideos,
    techniques,
    level: inst.level as MentorLevel,
  };
}

export async function getInstructorBySlug(slug: string): Promise<Instructor | undefined> {
  const prisma = getPrisma();
  const inst = await prisma.instructor.findUnique({
    where: { slug },
  });

  if (!inst) return undefined;

  let performanceVideos: string[] = [];
  let techniques: string[] = [];

  try {
    performanceVideos = JSON.parse(inst.performanceVideos);
  } catch {
    performanceVideos = [];
  }

  try {
    techniques = JSON.parse(inst.techniques);
  } catch {
    techniques = [];
  }

  return {
    id: inst.id,
    name: inst.name,
    specialty: inst.specialty,
    feature: inst.feature,
    experience: inst.experience,
    bio: inst.bio,
    image: inst.image,
    video: inst.video,
    sortOrder: inst.sortOrder,
    slug: inst.slug,
    presentationVideo: inst.presentationVideo,
    performanceVideos,
    techniques,
    level: inst.level as MentorLevel,
  };
}

export async function getInstructorByName(name: string): Promise<Instructor | undefined> {
  const prisma = getPrisma();
  const inst = await prisma.instructor.findFirst({
    where: { name },
  });

  if (!inst) return undefined;

  let performanceVideos: string[] = [];
  let techniques: string[] = [];

  try {
    performanceVideos = JSON.parse(inst.performanceVideos);
  } catch {
    performanceVideos = [];
  }

  try {
    techniques = JSON.parse(inst.techniques);
  } catch {
    techniques = [];
  }

  return {
    id: inst.id,
    name: inst.name,
    specialty: inst.specialty,
    feature: inst.feature,
    experience: inst.experience,
    bio: inst.bio,
    image: inst.image,
    video: inst.video,
    sortOrder: inst.sortOrder,
    slug: inst.slug,
    presentationVideo: inst.presentationVideo,
    performanceVideos,
    techniques,
    level: inst.level as MentorLevel,
  };
}

export async function createInstructor(
  data: Omit<Instructor, 'id'>
): Promise<Instructor> {
  const prisma = getPrisma();
  const slug = data.slug || createSlug(data.name);

  const created = await prisma.instructor.create({
    data: {
      name: data.name,
      specialty: data.specialty,
      feature: data.feature,
      experience: data.experience,
      bio: data.bio,
      image: data.image,
      video: data.video,
      sortOrder: data.sortOrder,
      slug,
      presentationVideo: data.presentationVideo ?? '',
      performanceVideos: JSON.stringify(data.performanceVideos ?? []),
      techniques: JSON.stringify(data.techniques ?? []),
      level: data.level,
    },
  });

  let performanceVideos: string[] = [];
  let techniques: string[] = [];

  try {
    performanceVideos = JSON.parse(created.performanceVideos);
  } catch {
    performanceVideos = [];
  }

  try {
    techniques = JSON.parse(created.techniques);
  } catch {
    techniques = [];
  }

  return {
    id: created.id,
    name: created.name,
    specialty: created.specialty,
    feature: created.feature,
    experience: created.experience,
    bio: created.bio,
    image: created.image,
    video: created.video,
    sortOrder: created.sortOrder,
    slug: created.slug,
    presentationVideo: created.presentationVideo,
    performanceVideos,
    techniques,
    level: created.level as MentorLevel,
  };
}

export async function updateInstructor(data: Instructor): Promise<Instructor> {
  const prisma = getPrisma();
  const updated = await prisma.instructor.update({
    where: { id: data.id },
    data: {
      name: data.name,
      specialty: data.specialty,
      feature: data.feature,
      experience: data.experience,
      bio: data.bio,
      image: data.image,
      video: data.video,
      sortOrder: data.sortOrder,
      slug: data.slug,
      presentationVideo: data.presentationVideo,
      performanceVideos: JSON.stringify(data.performanceVideos ?? []),
      techniques: JSON.stringify(data.techniques ?? []),
      level: data.level,
    },
  });

  let performanceVideos: string[] = [];
  let techniques: string[] = [];

  try {
    performanceVideos = JSON.parse(updated.performanceVideos);
  } catch {
    performanceVideos = [];
  }

  try {
    techniques = JSON.parse(updated.techniques);
  } catch {
    techniques = [];
  }

  return {
    id: updated.id,
    name: updated.name,
    specialty: updated.specialty,
    feature: updated.feature,
    experience: updated.experience,
    bio: updated.bio,
    image: updated.image,
    video: updated.video,
    sortOrder: updated.sortOrder,
    slug: updated.slug,
    presentationVideo: updated.presentationVideo,
    performanceVideos,
    techniques,
    level: updated.level as MentorLevel,
  };
}

export async function deleteInstructor(id: number): Promise<void> {
  const prisma = getPrisma();
  await prisma.instructor.delete({
    where: { id },
  });
}

// ─── Users ────────────────────────────────────────────────────────────────────

export async function getUserByEmail(email: string): Promise<AppUser | undefined> {
  const prisma = getPrisma();
  const user = await prisma.user.findUnique({
    where: { email },
  });

  if (!user) return undefined;
  return {
    id: user.id,
    email: user.email,
    passwordHash: user.passwordHash,
    name: user.name,
    phone: user.phone,
    phoneVerified: user.phoneVerified,
    phoneVerifyCode: user.phoneVerifyCode,
    phoneCodeExpires: user.phoneCodeExpires ? user.phoneCodeExpires.toISOString() : null,
    avatarUrl: user.avatarUrl,
    role: user.role as UserRole,
    emailVerified: user.emailVerified,
    verificationToken: user.verificationToken,
    tokenExpiresAt: user.tokenExpiresAt ? user.tokenExpiresAt.toISOString() : null,
    resetToken: user.resetToken,
    resetTokenExpires: user.resetTokenExpires ? user.resetTokenExpires.toISOString() : null,
    createdAt: user.createdAt.toISOString(),
  };
}

export async function getUserById(id: number): Promise<AppUser | undefined> {
  const prisma = getPrisma();
  const user = await prisma.user.findUnique({
    where: { id },
  });

  if (!user) return undefined;
  return {
    id: user.id,
    email: user.email,
    passwordHash: user.passwordHash,
    name: user.name,
    phone: user.phone,
    phoneVerified: user.phoneVerified,
    phoneVerifyCode: user.phoneVerifyCode,
    phoneCodeExpires: user.phoneCodeExpires ? user.phoneCodeExpires.toISOString() : null,
    avatarUrl: user.avatarUrl,
    role: user.role as UserRole,
    emailVerified: user.emailVerified,
    verificationToken: user.verificationToken,
    tokenExpiresAt: user.tokenExpiresAt ? user.tokenExpiresAt.toISOString() : null,
    resetToken: user.resetToken,
    resetTokenExpires: user.resetTokenExpires ? user.resetTokenExpires.toISOString() : null,
    createdAt: user.createdAt.toISOString(),
  };
}

export async function createUser(data: {
  email: string;
  passwordHash: string;
  phone?: string | null;
  avatarUrl?: string | null;
  role?: UserRole;
  verificationToken?: string;
  tokenExpiresAt?: string;
}): Promise<AppUser> {
  const prisma = getPrisma();
  const created = await prisma.user.create({
    data: {
      email: data.email,
      phone: data.phone ?? null,
      avatarUrl: data.avatarUrl ?? null,
      passwordHash: data.passwordHash,
      role: data.role ?? 'client',
      emailVerified: false,
      phoneVerified: data.phone ? true : false,
      verificationToken: data.verificationToken ?? null,
      tokenExpiresAt: data.tokenExpiresAt ? new Date(data.tokenExpiresAt) : null,
    },
  });

  return {
    id: created.id,
    email: created.email,
    passwordHash: created.passwordHash,
    name: created.name,
    phone: created.phone,
    phoneVerified: created.phoneVerified,
    phoneVerifyCode: created.phoneVerifyCode,
    phoneCodeExpires: created.phoneCodeExpires ? created.phoneCodeExpires.toISOString() : null,
    avatarUrl: created.avatarUrl,
    role: created.role as UserRole,
    emailVerified: created.emailVerified,
    verificationToken: created.verificationToken,
    tokenExpiresAt: created.tokenExpiresAt ? created.tokenExpiresAt.toISOString() : null,
    resetToken: created.resetToken,
    resetTokenExpires: created.resetTokenExpires ? created.resetTokenExpires.toISOString() : null,
    createdAt: created.createdAt.toISOString(),
  };
}

export async function updateUser(
  id: number,
  data: UserUpdateData
): Promise<void> {
  const prisma = getPrisma();

  if (Object.keys(data).length === 0) return;

  await prisma.user.update({
    where: { id },
    data: {
      ...(data.emailVerified !== undefined && { emailVerified: data.emailVerified }),
      ...(data.verificationToken !== undefined && { verificationToken: data.verificationToken }),
      ...(data.tokenExpiresAt !== undefined && {
        tokenExpiresAt: data.tokenExpiresAt ? new Date(data.tokenExpiresAt) : null,
      }),
      ...(data.role !== undefined && { role: data.role }),
      ...(data.passwordHash !== undefined && { passwordHash: data.passwordHash }),
      ...(data.name !== undefined && { name: data.name }),
      ...(data.phone !== undefined && { phone: data.phone }),
      ...(data.phoneVerified !== undefined && { phoneVerified: data.phoneVerified }),
      ...(data.phoneVerifyCode !== undefined && { phoneVerifyCode: data.phoneVerifyCode }),
      ...(data.phoneCodeExpires !== undefined && {
        phoneCodeExpires: data.phoneCodeExpires ? new Date(data.phoneCodeExpires) : null,
      }),
      ...(data.avatarUrl !== undefined && { avatarUrl: data.avatarUrl }),
    },
  });
}

export async function deleteUser(id: number): Promise<void> {
  const prisma = getPrisma();
  await prisma.user.delete({
    where: { id },
  });
}

export async function getAllUsers(): Promise<AppUser[]> {
  const prisma = getPrisma();
  const users = await prisma.user.findMany({
    orderBy: { createdAt: 'desc' },
  });

  return users.map((user) => ({
    id: user.id,
    email: user.email,
    passwordHash: user.passwordHash,
    name: user.name,
    phone: user.phone,
    phoneVerified: user.phoneVerified,
    phoneVerifyCode: user.phoneVerifyCode,
    phoneCodeExpires: user.phoneCodeExpires ? user.phoneCodeExpires.toISOString() : null,
    avatarUrl: user.avatarUrl,
    role: user.role as UserRole,
    emailVerified: user.emailVerified,
    verificationToken: user.verificationToken,
    tokenExpiresAt: user.tokenExpiresAt ? user.tokenExpiresAt.toISOString() : null,
    resetToken: user.resetToken,
    resetTokenExpires: user.resetTokenExpires ? user.resetTokenExpires.toISOString() : null,
    createdAt: user.createdAt.toISOString(),
  }));
}

export async function getUserByVerificationToken(token: string): Promise<AppUser | undefined> {
  const prisma = getPrisma();
  const user = await prisma.user.findUnique({
    where: { verificationToken: token },
  });

  if (!user) return undefined;
  return {
    id: user.id,
    email: user.email,
    passwordHash: user.passwordHash,
    name: user.name,
    phone: user.phone,
    phoneVerified: user.phoneVerified,
    phoneVerifyCode: user.phoneVerifyCode,
    phoneCodeExpires: user.phoneCodeExpires ? user.phoneCodeExpires.toISOString() : null,
    avatarUrl: user.avatarUrl,
    role: user.role as UserRole,
    emailVerified: user.emailVerified,
    verificationToken: user.verificationToken,
    tokenExpiresAt: user.tokenExpiresAt ? user.tokenExpiresAt.toISOString() : null,
    resetToken: user.resetToken,
    resetTokenExpires: user.resetTokenExpires ? user.resetTokenExpires.toISOString() : null,
    createdAt: user.createdAt.toISOString(),
  };
}

export async function getUserByResetToken(token: string): Promise<AppUser | undefined> {
  const prisma = getPrisma();
  const user = await prisma.user.findUnique({
    where: { resetToken: token },
  });

  if (!user) return undefined;
  return {
    id: user.id,
    email: user.email,
    passwordHash: user.passwordHash,
    name: user.name,
    phone: user.phone,
    phoneVerified: user.phoneVerified,
    phoneVerifyCode: user.phoneVerifyCode,
    phoneCodeExpires: user.phoneCodeExpires ? user.phoneCodeExpires.toISOString() : null,
    avatarUrl: user.avatarUrl,
    role: user.role as UserRole,
    emailVerified: user.emailVerified,
    verificationToken: user.verificationToken,
    tokenExpiresAt: user.tokenExpiresAt ? user.tokenExpiresAt.toISOString() : null,
    resetToken: user.resetToken,
    resetTokenExpires: user.resetTokenExpires ? user.resetTokenExpires.toISOString() : null,
    createdAt: user.createdAt.toISOString(),
  };
}

export async function setPasswordResetToken(
  userId: number,
  token: string,
  expiresAt: string
): Promise<void> {
  const prisma = getPrisma();
  await prisma.user.update({
    where: { id: userId },
    data: {
      resetToken: token,
      resetTokenExpires: new Date(expiresAt),
    },
  });
}

export async function clearPasswordResetToken(userId: number): Promise<void> {
  const prisma = getPrisma();
  await prisma.user.update({
    where: { id: userId },
    data: {
      resetToken: null,
      resetTokenExpires: null,
    },
  });
}

export async function updateUserPassword(userId: number, passwordHash: string): Promise<void> {
  const prisma = getPrisma();
  await prisma.user.update({
    where: { id: userId },
    data: {
      passwordHash,
      resetToken: null,
      resetTokenExpires: null,
    },
  });
}

// ─── Programs ──────────────────────────────────────────────────────────────────

export async function getAllPrograms(): Promise<Program[]> {
  const prisma = getPrisma();
  const programs = await prisma.program.findMany({
    orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
  });

  return programs.map((p) => {
    let packages: Program['packages'] = [];
    let features: string[] = [];

    try {
      packages = JSON.parse(p.packages);
    } catch {
      packages = [];
    }

    try {
      features = JSON.parse(p.features);
    } catch {
      features = [];
    }

    return {
      id: p.id,
      slug: p.slug,
      title: p.title,
      shortDescription: p.shortDescription,
      fullDescription: p.fullDescription,
      packages,
      lessonDuration: p.lessonDuration,
      programDuration: p.programDuration,
      features,
      isPopular: p.isPopular,
      sortOrder: p.sortOrder,
      masterMultiplier: p.masterMultiplier,
      createdAt: p.createdAt.toISOString(),
      updatedAt: p.updatedAt.toISOString(),
    };
  });
}

export async function getProgramBySlug(slug: string): Promise<Program | undefined> {
  const prisma = getPrisma();
  const p = await prisma.program.findUnique({
    where: { slug },
  });

  if (!p) return undefined;

  let packages: Program['packages'] = [];
  let features: string[] = [];

  try {
    packages = JSON.parse(p.packages);
  } catch {
    packages = [];
  }

  try {
    features = JSON.parse(p.features);
  } catch {
    features = [];
  }

  return {
    id: p.id,
    slug: p.slug,
    title: p.title,
    shortDescription: p.shortDescription,
    fullDescription: p.fullDescription,
    packages,
    lessonDuration: p.lessonDuration,
    programDuration: p.programDuration,
    features,
    isPopular: p.isPopular,
    sortOrder: p.sortOrder,
    masterMultiplier: p.masterMultiplier,
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
  };
}

export async function getProgramById(id: number): Promise<Program | undefined> {
  const prisma = getPrisma();
  const p = await prisma.program.findUnique({
    where: { id },
  });

  if (!p) return undefined;

  let packages: Program['packages'] = [];
  let features: string[] = [];

  try {
    packages = JSON.parse(p.packages);
  } catch {
    packages = [];
  }

  try {
    features = JSON.parse(p.features);
  } catch {
    features = [];
  }

  return {
    id: p.id,
    slug: p.slug,
    title: p.title,
    shortDescription: p.shortDescription,
    fullDescription: p.fullDescription,
    packages,
    lessonDuration: p.lessonDuration,
    programDuration: p.programDuration,
    features,
    isPopular: p.isPopular,
    sortOrder: p.sortOrder,
    masterMultiplier: p.masterMultiplier,
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
  };
}

export async function createProgram(
  data: Omit<Program, 'id' | 'createdAt' | 'updatedAt'>
): Promise<Program> {
  const prisma = getPrisma();
  const created = await prisma.program.create({
    data: {
      slug: data.slug,
      title: data.title,
      shortDescription: data.shortDescription,
      fullDescription: data.fullDescription,
      packages: JSON.stringify(data.packages ?? []),
      lessonDuration: data.lessonDuration,
      programDuration: data.programDuration,
      features: JSON.stringify(data.features ?? []),
      isPopular: data.isPopular,
      sortOrder: data.sortOrder,
      masterMultiplier: data.masterMultiplier,
    },
  });

  let packages: Program['packages'] = [];
  let features: string[] = [];

  try {
    packages = JSON.parse(created.packages);
  } catch {
    packages = [];
  }

  try {
    features = JSON.parse(created.features);
  } catch {
    features = [];
  }

  return {
    id: created.id,
    slug: created.slug,
    title: created.title,
    shortDescription: created.shortDescription,
    fullDescription: created.fullDescription,
    packages,
    lessonDuration: created.lessonDuration,
    programDuration: created.programDuration,
    features,
    isPopular: created.isPopular,
    sortOrder: created.sortOrder,
    masterMultiplier: created.masterMultiplier,
    createdAt: created.createdAt.toISOString(),
    updatedAt: created.updatedAt.toISOString(),
  };
}

export async function updateProgram(data: Program): Promise<Program> {
  const prisma = getPrisma();
  const updated = await prisma.program.update({
    where: { id: data.id },
    data: {
      slug: data.slug,
      title: data.title,
      shortDescription: data.shortDescription,
      fullDescription: data.fullDescription,
      packages: JSON.stringify(data.packages ?? []),
      lessonDuration: data.lessonDuration,
      programDuration: data.programDuration,
      features: JSON.stringify(data.features ?? []),
      isPopular: data.isPopular,
      sortOrder: data.sortOrder,
      masterMultiplier: data.masterMultiplier,
    },
  });

  let packages: Program['packages'] = [];
  let features: string[] = [];

  try {
    packages = JSON.parse(updated.packages);
  } catch {
    packages = [];
  }

  try {
    features = JSON.parse(updated.features);
  } catch {
    features = [];
  }

  return {
    id: updated.id,
    slug: updated.slug,
    title: updated.title,
    shortDescription: updated.shortDescription,
    fullDescription: updated.fullDescription,
    packages,
    lessonDuration: updated.lessonDuration,
    programDuration: updated.programDuration,
    features,
    isPopular: updated.isPopular,
    sortOrder: updated.sortOrder,
    masterMultiplier: updated.masterMultiplier,
    createdAt: updated.createdAt.toISOString(),
    updatedAt: updated.updatedAt.toISOString(),
  };
}

export async function deleteProgram(id: number): Promise<void> {
  const prisma = getPrisma();
  await prisma.program.delete({
    where: { id },
  });
}

// ─── SMS Log ───────────────────────────────────────────────────────────────────

const SMS_LIMIT_PER_PHONE = 3;
const SMS_LIMIT_PER_IP = 10;
const SMS_LIMIT_PERIOD_HOURS = 24;

/**
 * Count SMS sent to a phone in the last 24 hours
 */
export async function countSmsByPhone(phone: string): Promise<number> {
  const prisma = getPrisma();
  const since = new Date(Date.now() - SMS_LIMIT_PERIOD_HOURS * 60 * 60 * 1000);
  return prisma.smsLog.count({
    where: {
      phone,
      createdAt: { gte: since },
    },
  });
}

/**
 * Count SMS sent from an IP in the last 24 hours
 */
export async function countSmsByIp(ip: string): Promise<number> {
  const prisma = getPrisma();
  const since = new Date(Date.now() - SMS_LIMIT_PERIOD_HOURS * 60 * 60 * 1000);
  return prisma.smsLog.count({
    where: {
      ip,
      createdAt: { gte: since },
    },
  });
}

/**
 * Log an SMS sent
 */
export async function logSmsSent(phone: string, ip: string | null, userId: number | null): Promise<void> {
  const prisma = getPrisma();
  await prisma.smsLog.create({
    data: {
      phone,
      ip,
      userId,
    },
  });
}

/**
 * Check if SMS can be sent (rate limiting)
 */
export async function canSendSms(phone: string, ip: string | null): Promise<{ allowed: boolean; reason?: string }> {
  const phoneCount = await countSmsByPhone(phone);
  if (phoneCount >= SMS_LIMIT_PER_PHONE) {
    return { allowed: false, reason: `Превышен лимит SMS на этот номер (${SMS_LIMIT_PER_PHONE} в сутки)` };
  }

  if (ip) {
    const ipCount = await countSmsByIp(ip);
    if (ipCount >= SMS_LIMIT_PER_IP) {
      return { allowed: false, reason: `Превышен лимит SMS с вашего IP (${SMS_LIMIT_PER_IP} в сутки)` };
    }
  }

  return { allowed: true };
}

// ─── Contest: Contestants ──────────────────────────────────────────────────────

export async function getAllContestants(): Promise<Contestant[]> {
  const prisma = getPrisma();
  const rows = await prisma.contestant.findMany({
    orderBy: { id: 'asc' },
  });

  return rows.map(({
    id,
    name,
    song,
    originalArtist,
    photoUrl
  }) => ({
    id,
    name,
    song,
    originalArtist,
    photoUrl,
  }));
}

export async function getContestantById(id: number): Promise<Contestant | undefined> {
  const prisma = getPrisma();
  const contestant = await prisma.contestant.findUnique({
    where: { id },
  });

  if (!contestant) return undefined;
  return {
    id: contestant.id,
    name: contestant.name,
    song: contestant.song,
    originalArtist: contestant.originalArtist,
    photoUrl: contestant.photoUrl,
  };
}

export async function createContestant(data: Omit<Contestant, 'id'>): Promise<Contestant> {
  const prisma = getPrisma();
  const created = await prisma.contestant.create({
    data: {
      name: data.name,
      song: data.song,
      originalArtist: data.originalArtist,
      photoUrl: data.photoUrl,
    },
  });

  return {
    id: created.id,
    name: created.name,
    song: created.song,
    originalArtist: created.originalArtist,
    photoUrl: created.photoUrl,
  };
}

export async function updateContestant(data: Contestant): Promise<Contestant> {
  const prisma = getPrisma();
  const updated = await prisma.contestant.update({
    where: { id: data.id },
    data: {
      name: data.name,
      song: data.song,
      originalArtist: data.originalArtist,
      photoUrl: data.photoUrl,
    },
  });

  return {
    id: updated.id,
    name: updated.name,
    song: updated.song,
    originalArtist: updated.originalArtist,
    photoUrl: updated.photoUrl,
  };
}

export async function deleteContestant(id: number): Promise<void> {
  const prisma = getPrisma();
  await prisma.contestant.delete({
    where: { id },
  });
}

// ─── Contest: Results ───────────────────────────────────────────────────────────

export async function getContestResults(): Promise<ContestResult[]> {
  const prisma = getPrisma();
  const rows = await prisma.contestant.findMany({
    orderBy: { id: 'asc' },
    include: { _count: { select: { votes: true } } },
  });

  return rows.map((c) => ({
    id: c.id,
    name: c.name,
    song: c.song,
    originalArtist: c.originalArtist,
    photoUrl: c.photoUrl,
    votes: c._count.votes,
  }));
}

// ─── Contest: Votes ─────────────────────────────────────────────────────────────

export async function getVoteStatusByUserId(userId: number): Promise<ContestVoteStatus> {
  const prisma = getPrisma();
  const vote = await prisma.contestVote.findUnique({
    where: { userId },
  });

  return { hasVoted: !!vote, contestantId: vote?.contestantId ?? null };
}

/** Создаёт голос пользователя или обновляет ссылку на Contestant, если голос уже существует. */
export async function upsertContestVote(userId: number, contestantId: number): Promise<{ created: boolean }> {
  const prisma = getPrisma();
  const existing = await prisma.contestVote.findUnique({
    where: { userId },
  });

  await prisma.contestVote.upsert({
    where: { userId },
    update: { contestantId },
    create: { userId, contestantId },
  });

  return { created: !existing };
}

/**
 * Удаляет все голоса конкурса, обнуляя результаты для всех участников.
 * Записи Contestant не затрагиваются.
 * @returns количество удалённых записей ContestVote
 */
export async function resetContestVotes(): Promise<number> {
  const prisma = getPrisma();
  const { count } = await prisma.contestVote.deleteMany({});
  return count;
}

// ─── Cleanup ───────────────────────────────────────────────────────────────────

export async function closePrisma(): Promise<void> {
  if (prismaInstance) {
    await prismaInstance.$disconnect();
    prismaInstance = null;
  }
}
