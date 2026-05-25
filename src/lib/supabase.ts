import { createClient, type User } from "@supabase/supabase-js";
import type { AppState, LearningResource, LearningTask, Skill, StudySession } from "../types";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const supabaseEnabled = Boolean(url && anonKey);

export const supabase = supabaseEnabled ? createClient(url!, anonKey!) : null;

export type AuthProfile = {
  user: User | null;
  email: string;
};

const toSkillRow = (skill: Skill, userId: string) => ({
  id: skill.id,
  name: skill.name,
  description: skill.description,
  total_minutes: skill.totalMinutes,
  is_public: skill.visibility === "public",
  owner_id: userId,
  owner_name: skill.ownerName,
  source_skill_id: skill.sourceSkillId,
  created_at: skill.createdAt,
  updated_at: skill.updatedAt,
});

const toTaskRow = (task: LearningTask) => ({
  id: task.id,
  skill_id: task.skillId,
  title: task.title,
  duration_minutes: task.durationMinutes,
  order_index: task.order,
  completed: task.completed,
  created_at: task.createdAt,
});

const toResourceRow = (resource: LearningResource) => ({
  id: resource.id,
  skill_id: resource.skillId,
  task_id: resource.taskId ?? null,
  type: resource.type,
  title: resource.title,
  url: resource.url ?? null,
  storage_path: resource.storagePath ?? null,
  file_name: resource.fileName ?? null,
  created_at: resource.createdAt,
});

const toSessionRow = (session: StudySession) => ({
  id: session.id,
  skill_id: session.skillId,
  task_id: session.taskId,
  started_at: session.startedAt,
  planned_minutes: session.plannedMinutes,
  ended_at: session.endedAt ?? null,
  completed: session.completed,
});

export async function signInWithEmail(email: string) {
  if (!supabase) {
    throw new Error("Supabase is not configured.");
  }

  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: {
      emailRedirectTo: window.location.origin,
    },
  });

  if (error) {
    throw error;
  }
}

export async function signOut() {
  if (!supabase) {
    return;
  }

  await supabase.auth.signOut();
}

export async function getCurrentUser() {
  if (!supabase) {
    return null;
  }

  const { data } = await supabase.auth.getUser();
  return data.user;
}

export async function syncStateToCloud(state: AppState, user: User) {
  if (!supabase) {
    throw new Error("Supabase is not configured.");
  }

  const skills = state.skills.map((skill) => toSkillRow(skill, user.id));
  const tasks = state.tasks.map(toTaskRow);
  const resources = state.resources.map(toResourceRow);
  const sessions = state.sessions.map(toSessionRow);

  if (skills.length) {
    const { error } = await supabase.from("skills").upsert(skills);
    if (error) throw error;
  }

  if (tasks.length) {
    const { error } = await supabase.from("tasks").upsert(tasks);
    if (error) throw error;
  }

  if (resources.length) {
    const { error } = await supabase.from("resources").upsert(resources);
    if (error) throw error;
  }

  if (sessions.length) {
    const { error } = await supabase.from("study_sessions").upsert(sessions);
    if (error) throw error;
  }
}

export async function publishSkillToCloud(skill: Skill, user: User) {
  if (!supabase) {
    throw new Error("Supabase is not configured.");
  }

  const { error } = await supabase
    .from("skills")
    .upsert(toSkillRow({ ...skill, visibility: "public" }, user.id));

  if (error) {
    throw error;
  }
}

export async function fetchPublicSkills() {
  if (!supabase) {
    return [];
  }

  const { data, error } = await supabase
    .from("skills")
    .select("id,name,description,total_minutes,is_public,owner_id,owner_name,source_skill_id,created_at,updated_at")
    .eq("is_public", true)
    .order("updated_at", { ascending: false })
    .limit(30);

  if (error) {
    throw error;
  }

  return (data ?? []).map((row) => ({
    id: row.id,
    name: row.name,
    description: row.description ?? "",
    totalMinutes: row.total_minutes ?? 0,
    visibility: row.is_public ? "public" : "private",
    ownerId: row.owner_id,
    ownerName: row.owner_name ?? "匿名用户",
    sourceSkillId: row.source_skill_id ?? undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  })) satisfies Skill[];
}

export async function fetchPublicSkillDetails(skillId: string) {
  if (!supabase) {
    return { tasks: [], resources: [] };
  }

  const [{ data: tasks, error: tasksError }, { data: resources, error: resourcesError }] =
    await Promise.all([
      supabase
        .from("tasks")
        .select("id,skill_id,title,duration_minutes,order_index,completed,created_at")
        .eq("skill_id", skillId)
        .order("order_index", { ascending: true }),
      supabase
        .from("resources")
        .select("id,skill_id,task_id,type,title,url,storage_path,file_name,created_at")
        .eq("skill_id", skillId),
    ]);

  if (tasksError) throw tasksError;
  if (resourcesError) throw resourcesError;

  return {
    tasks: (tasks ?? []).map((row) => ({
      id: row.id,
      skillId: row.skill_id,
      title: row.title,
      durationMinutes: row.duration_minutes,
      order: row.order_index,
      completed: row.completed,
      createdAt: row.created_at,
    })) satisfies LearningTask[],
    resources: (resources ?? []).map((row) => ({
      id: row.id,
      skillId: row.skill_id,
      taskId: row.task_id ?? undefined,
      type: row.type,
      title: row.title,
      url: row.url ?? undefined,
      storagePath: row.storage_path ?? undefined,
      fileName: row.file_name ?? undefined,
      createdAt: row.created_at,
    })) satisfies LearningResource[],
  };
}

export async function uploadResourceFile(userId: string, skillId: string, file: File) {
  if (!supabase) {
    throw new Error("Supabase is not configured.");
  }

  const safeName = file.name.replace(/[^\w.\-\u4e00-\u9fa5]/g, "_");
  const path = `${userId}/${skillId}/${crypto.randomUUID()}-${safeName}`;
  const { error } = await supabase.storage.from("study-resources").upload(path, file);

  if (error) {
    throw error;
  }

  const { data } = supabase.storage.from("study-resources").getPublicUrl(path);
  return { path, publicUrl: data.publicUrl };
}
