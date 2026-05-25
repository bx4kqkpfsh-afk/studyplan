export type SkillVisibility = "private" | "public";

export type ResourceType = "video" | "web" | "pdf" | "word" | "file";

export type Skill = {
  id: string;
  name: string;
  description: string;
  totalMinutes: number;
  visibility: SkillVisibility;
  ownerId?: string;
  ownerName?: string;
  sourceSkillId?: string;
  createdAt: string;
  updatedAt: string;
};

export type LearningTask = {
  id: string;
  skillId: string;
  title: string;
  durationMinutes: number;
  order: number;
  completed: boolean;
  createdAt: string;
};

export type LearningResource = {
  id: string;
  skillId: string;
  taskId?: string;
  type: ResourceType;
  title: string;
  url?: string;
  storagePath?: string;
  fileName?: string;
  createdAt: string;
};

export type StudySession = {
  id: string;
  taskId: string;
  skillId: string;
  startedAt: string;
  plannedMinutes: number;
  endedAt?: string;
  completed: boolean;
};

export type AppState = {
  skills: Skill[];
  tasks: LearningTask[];
  resources: LearningResource[];
  sessions: StudySession[];
};

export type TimerSnapshot = {
  taskId: string;
  remainingSeconds: number;
  running: boolean;
  updatedAt: number;
};
