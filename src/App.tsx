import { useEffect, useMemo, useRef, useState } from "react";
import {
  Bell,
  BookOpen,
  BrainCircuit,
  Check,
  Clock3,
  Code2,
  Copy,
  ExternalLink,
  FileText,
  Globe2,
  Github,
  Library,
  LinkIcon,
  LogOut,
  MonitorPlay,
  Pause,
  Play,
  Plus,
  RefreshCcw,
  Search,
  Share2,
  Trash2,
  Upload,
  User,
} from "lucide-react";
import type {
  AppState,
  LearningResource,
  LearningTask,
  ResourceType,
  Skill,
  StudySession,
  TimerSnapshot,
} from "./types";
import { createId, loadState, loadTimers, saveState, saveTimers } from "./lib/localStore";
import { formatClock, formatMinutes, minutesToSeconds } from "./lib/time";
import studyPlanHero from "./assets/study-plan-hero.png";
import {
  fetchPublicSkillDetails,
  fetchPublicSkills,
  getCurrentUser,
  publishSkillToCloud,
  signInWithEmail,
  signOut,
  supabase,
  supabaseEnabled,
  syncStateToCloud,
  uploadResourceFile,
} from "./lib/supabase";

type View = "study" | "resources" | "timer" | "market";

const viewItems: Array<{ id: View; label: string; icon: typeof BookOpen }> = [
  { id: "study", label: "我的学习", icon: BookOpen },
  { id: "resources", label: "资料库", icon: Library },
  { id: "timer", label: "计时器", icon: Clock3 },
  { id: "market", label: "Skill 广场", icon: Globe2 },
];

const resourceLabels: Record<ResourceType, string> = {
  video: "视频",
  web: "网页",
  pdf: "PDF",
  word: "Word",
  file: "文件",
};

const nowIso = () => new Date().toISOString();

function App() {
  const [state, setState] = useState<AppState>(() => loadState());
  const [timers, setTimers] = useState<Record<string, TimerSnapshot>>(() => loadTimers());
  const [activeView, setActiveView] = useState<View>("study");
  const [selectedSkillId, setSelectedSkillId] = useState("");
  const [authEmail, setAuthEmail] = useState("");
  const [userEmail, setUserEmail] = useState("");
  const [userId, setUserId] = useState("");
  const [message, setMessage] = useState("");
  const [publicSkills, setPublicSkills] = useState<Skill[]>([]);
  const notifiedTimers = useRef<Set<string>>(new Set());

  const [skillForm, setSkillForm] = useState({
    name: "",
    description: "",
    totalMinutes: 600,
  });
  const [taskForm, setTaskForm] = useState({
    title: "",
    durationMinutes: 45,
  });
  const [resourceForm, setResourceForm] = useState({
    title: "",
    url: "",
    type: "video" as ResourceType,
    taskId: "",
  });

  useEffect(() => saveState(state), [state]);
  useEffect(() => saveTimers(timers), [timers]);

  useEffect(() => {
    if (!selectedSkillId && state.skills.length) {
      setSelectedSkillId(state.skills[0].id);
    }
  }, [selectedSkillId, state.skills]);

  useEffect(() => {
    if (!supabase) {
      return;
    }

    getCurrentUser().then((currentUser) => {
      setUserId(currentUser?.id ?? "");
      setUserEmail(currentUser?.email ?? "");
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setUserId(session?.user.id ?? "");
      setUserEmail(session?.user.email ?? "");
    });

    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (activeView !== "market") {
      return;
    }

    if (!supabaseEnabled) {
      setPublicSkills(state.skills.filter((skill) => skill.visibility === "public"));
      return;
    }

    fetchPublicSkills()
      .then(setPublicSkills)
      .catch((error) => setMessage(`读取 Skill 广场失败：${error.message}`));
  }, [activeView, state.skills]);

  const selectedSkill = state.skills.find((skill) => skill.id === selectedSkillId);
  const selectedTasks = useMemo(
    () =>
      state.tasks
        .filter((task) => task.skillId === selectedSkillId)
        .sort((left, right) => left.order - right.order),
    [selectedSkillId, state.tasks],
  );
  const selectedResources = useMemo(
    () => state.resources.filter((resource) => resource.skillId === selectedSkillId),
    [selectedSkillId, state.resources],
  );
  const totalPlannedMinutes = selectedTasks.reduce(
    (sum, task) => sum + task.durationMinutes,
    0,
  );

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      setTimers((previous) => {
        const next = { ...previous };
        const completedTaskIds: string[] = [];

        Object.values(previous).forEach((timer) => {
          if (!timer.running) {
            return;
          }

          const updatedTimer = {
            ...timer,
            remainingSeconds: Math.max(0, timer.remainingSeconds - 1),
            updatedAt: Date.now(),
          };
          next[timer.taskId] = updatedTimer;

          if (updatedTimer.remainingSeconds === 0 && !notifiedTimers.current.has(timer.taskId)) {
            notifiedTimers.current.add(timer.taskId);
            completedTaskIds.push(timer.taskId);
          }
        });

        if (completedTaskIds.length) {
          window.setTimeout(() => {
            completedTaskIds.forEach(markTimerFinished);
          }, 0);
        }

        return next;
      });
    }, 1000);

    return () => window.clearInterval(intervalId);
  }, [state.tasks]);

  function updateState(updater: (current: AppState) => AppState) {
    setState((current) => updater(current));
  }

  function showMessage(nextMessage: string) {
    setMessage(nextMessage);
    window.setTimeout(() => setMessage(""), 4200);
  }

  function createSkill() {
    const name = skillForm.name.trim();

    if (!name) {
      showMessage("请先输入想学习的技能名称。");
      return;
    }

    const skill: Skill = {
      id: createId("skill"),
      name,
      description: skillForm.description.trim(),
      totalMinutes: Math.max(1, Number(skillForm.totalMinutes) || 1),
      visibility: "private",
      ownerId: userId || undefined,
      ownerName: userEmail || "本地用户",
      createdAt: nowIso(),
      updatedAt: nowIso(),
    };

    updateState((current) => ({
      ...current,
      skills: [skill, ...current.skills],
    }));
    setSelectedSkillId(skill.id);
    setSkillForm({ name: "", description: "", totalMinutes: 600 });
  }

  function updateSelectedSkill(patch: Partial<Skill>) {
    if (!selectedSkill) {
      return;
    }

    updateState((current) => ({
      ...current,
      skills: current.skills.map((skill) =>
        skill.id === selectedSkill.id ? { ...skill, ...patch, updatedAt: nowIso() } : skill,
      ),
    }));
  }

  function deleteSelectedSkill() {
    if (!selectedSkill) {
      return;
    }

    updateState((current) => ({
      skills: current.skills.filter((skill) => skill.id !== selectedSkill.id),
      tasks: current.tasks.filter((task) => task.skillId !== selectedSkill.id),
      resources: current.resources.filter((resource) => resource.skillId !== selectedSkill.id),
      sessions: current.sessions.filter((session) => session.skillId !== selectedSkill.id),
    }));
    setSelectedSkillId("");
  }

  function addTask() {
    if (!selectedSkill) {
      showMessage("请先创建或选择一个技能。");
      return;
    }

    const title = taskForm.title.trim();
    if (!title) {
      showMessage("请输入学习任务名称。");
      return;
    }

    const task: LearningTask = {
      id: createId("task"),
      skillId: selectedSkill.id,
      title,
      durationMinutes: Math.max(1, Number(taskForm.durationMinutes) || 1),
      order: selectedTasks.length + 1,
      completed: false,
      createdAt: nowIso(),
    };

    updateState((current) => ({ ...current, tasks: [...current.tasks, task] }));
    setTaskForm({ title: "", durationMinutes: 45 });
  }

  function updateTask(taskId: string, patch: Partial<LearningTask>) {
    updateState((current) => ({
      ...current,
      tasks: current.tasks.map((task) => (task.id === taskId ? { ...task, ...patch } : task)),
    }));
  }

  function deleteTask(taskId: string) {
    updateState((current) => ({
      ...current,
      tasks: current.tasks.filter((task) => task.id !== taskId),
      resources: current.resources.filter((resource) => resource.taskId !== taskId),
      sessions: current.sessions.filter((session) => session.taskId !== taskId),
    }));
    setTimers((current) => {
      const next = { ...current };
      delete next[taskId];
      return next;
    });
  }

  function addResource(nextResource?: Partial<LearningResource>) {
    if (!selectedSkill) {
      showMessage("请先创建或选择一个技能。");
      return;
    }

    const title = (nextResource?.title ?? resourceForm.title).trim();
    const url = (nextResource?.url ?? resourceForm.url).trim();
    const type = nextResource?.type ?? resourceForm.type;

    if (!title || !url) {
      showMessage("请填写资料标题和链接。");
      return;
    }

    const resource: LearningResource = {
      id: createId("resource"),
      skillId: selectedSkill.id,
      taskId: resourceForm.taskId || undefined,
      type,
      title,
      url,
      storagePath: nextResource?.storagePath,
      fileName: nextResource?.fileName,
      createdAt: nowIso(),
    };

    updateState((current) => ({
      ...current,
      resources: [resource, ...current.resources],
    }));
    setResourceForm({ title: "", url: "", type: "video", taskId: "" });
  }

  function deleteResource(resourceId: string) {
    updateState((current) => ({
      ...current,
      resources: current.resources.filter((resource) => resource.id !== resourceId),
    }));
  }

  async function handleFileUpload(file: File | null) {
    if (!file || !selectedSkill) {
      return;
    }

    if (!userId || !supabaseEnabled) {
      showMessage("文件上传需要先配置 Supabase 并登录。");
      return;
    }

    try {
      const { path, publicUrl } = await uploadResourceFile(userId, selectedSkill.id, file);
      const extension = file.name.split(".").pop()?.toLowerCase();
      const type: ResourceType =
        extension === "pdf" ? "pdf" : extension === "doc" || extension === "docx" ? "word" : "file";

      addResource({
        title: file.name,
        url: publicUrl,
        type,
        storagePath: path,
        fileName: file.name,
      });
      showMessage("文件已上传到云端资料库。");
    } catch (error) {
      showMessage(`上传失败：${error instanceof Error ? error.message : "未知错误"}`);
    }
  }

  function startTimer(task: LearningTask) {
    if ("Notification" in window && Notification.permission === "default") {
      Notification.requestPermission();
    }

    const previous = timers[task.id];
    const session: StudySession = {
      id: createId("session"),
      taskId: task.id,
      skillId: task.skillId,
      startedAt: nowIso(),
      plannedMinutes: task.durationMinutes,
      completed: false,
    };

    updateState((current) => ({ ...current, sessions: [session, ...current.sessions] }));
    notifiedTimers.current.delete(task.id);
    setTimers((current) => ({
      ...current,
      [task.id]: {
        taskId: task.id,
        remainingSeconds: previous?.remainingSeconds || minutesToSeconds(task.durationMinutes),
        running: true,
        updatedAt: Date.now(),
      },
    }));
  }

  function pauseTimer(taskId: string) {
    setTimers((current) => ({
      ...current,
      ...(current[taskId]
        ? { [taskId]: { ...current[taskId], running: false, updatedAt: Date.now() } }
        : {}),
    }));
  }

  function resetTimer(task: LearningTask) {
    notifiedTimers.current.delete(task.id);
    setTimers((current) => ({
      ...current,
      [task.id]: {
        taskId: task.id,
        remainingSeconds: minutesToSeconds(task.durationMinutes),
        running: false,
        updatedAt: Date.now(),
      },
    }));
  }

  function markTimerFinished(taskId: string) {
    const task = state.tasks.find((item) => item.id === taskId);
    if (!task) {
      return;
    }

    updateTask(taskId, { completed: true });
    updateState((current) => ({
      ...current,
      sessions: current.sessions.map((session) =>
        session.taskId === taskId && !session.completed
          ? { ...session, completed: true, endedAt: nowIso() }
          : session,
      ),
    }));
    setTimers((current) => ({
      ...current,
      [taskId]: { ...current[taskId], running: false, remainingSeconds: 0, updatedAt: Date.now() },
    }));

    const text = `“${task.title}” 的学习时间到了。`;
    if ("Notification" in window && Notification.permission === "granted") {
      new Notification("学习提醒", { body: text });
    }
    window.alert(text);
  }

  async function sendMagicLink() {
    if (!authEmail.trim()) {
      showMessage("请输入邮箱。");
      return;
    }

    if (!supabaseEnabled) {
      showMessage("请先在 .env 中配置 Supabase URL 和 Anon Key。");
      return;
    }

    try {
      await signInWithEmail(authEmail.trim());
      showMessage("登录链接已发送，请检查邮箱。");
      setAuthEmail("");
    } catch (error) {
      showMessage(`登录失败：${error instanceof Error ? error.message : "未知错误"}`);
    }
  }

  async function syncToCloud() {
    if (!supabaseEnabled || !userId) {
      showMessage("请先配置 Supabase 并登录。");
      return;
    }

    const currentUser = await getCurrentUser();
    if (!currentUser) {
      showMessage("登录状态已过期，请重新登录。");
      return;
    }

    try {
      await syncStateToCloud(state, currentUser);
      showMessage("本地计划已同步到云端。");
    } catch (error) {
      showMessage(`同步失败：${error instanceof Error ? error.message : "未知错误"}`);
    }
  }

  async function publishSelectedSkill() {
    if (!selectedSkill) {
      return;
    }

    if (!supabaseEnabled || !userId) {
      updateSelectedSkill({ visibility: "public" });
      showMessage("当前为本地模式，已发布到本地 Skill 广场预览。");
      return;
    }

    const currentUser = await getCurrentUser();
    if (!currentUser) {
      showMessage("请先登录。");
      return;
    }

    try {
      await publishSkillToCloud(selectedSkill, currentUser);
      updateSelectedSkill({
        visibility: "public",
        ownerId: currentUser.id,
        ownerName: currentUser.email ?? "匿名用户",
      });
      showMessage("Skill 已发布到广场。");
    } catch (error) {
      showMessage(`发布失败：${error instanceof Error ? error.message : "未知错误"}`);
    }
  }

  async function copyPublicSkill(skill: Skill) {
    let sourceTasks = state.tasks.filter((task) => task.skillId === skill.id);
    let sourceResources = state.resources.filter((resource) => resource.skillId === skill.id);

    if (supabaseEnabled) {
      try {
        const details = await fetchPublicSkillDetails(skill.id);
        sourceTasks = details.tasks;
        sourceResources = details.resources;
      } catch (error) {
        showMessage(`复制失败：${error instanceof Error ? error.message : "未知错误"}`);
        return;
      }
    }

    const copiedSkillId = createId("skill");
    const taskIdMap = new Map<string, string>();
    const copiedSkill: Skill = {
      ...skill,
      id: copiedSkillId,
      visibility: "private",
      ownerId: userId || undefined,
      ownerName: userEmail || "本地用户",
      sourceSkillId: skill.id,
      createdAt: nowIso(),
      updatedAt: nowIso(),
    };
    const copiedTasks = sourceTasks.map((task) => {
      const nextTaskId = createId("task");
      taskIdMap.set(task.id, nextTaskId);
      return {
        ...task,
        id: nextTaskId,
        skillId: copiedSkillId,
        completed: false,
        createdAt: nowIso(),
      };
    });
    const copiedResources = sourceResources.map((resource) => ({
      ...resource,
      id: createId("resource"),
      skillId: copiedSkillId,
      taskId: resource.taskId ? taskIdMap.get(resource.taskId) : undefined,
      createdAt: nowIso(),
    }));

    updateState((current) => ({
      ...current,
      skills: [copiedSkill, ...current.skills],
      tasks: [...copiedTasks, ...current.tasks],
      resources: [...copiedResources, ...current.resources],
    }));
    setSelectedSkillId(copiedSkillId);
    setActiveView("study");
    showMessage("已复制到我的学习。");
  }

  const selectedTaskName = (taskId?: string) =>
    state.tasks.find((task) => task.id === taskId)?.title ?? "未关联任务";

  return (
    <main className="app-shell">
      <header className="topbar">
        <div>
          <p className="eyebrow">StudyPlan V1</p>
          <h1>学习计划</h1>
        </div>
        <div className="auth-panel">
          <span className={supabaseEnabled ? "status-pill online" : "status-pill"}>
            {supabaseEnabled ? "Supabase 已配置" : "本地模式"}
          </span>
          {userEmail ? (
            <div className="user-chip">
              <User size={16} />
              <span>{userEmail}</span>
              <button className="icon-button" onClick={() => signOut()} title="退出登录">
                <LogOut size={16} />
              </button>
            </div>
          ) : (
            <div className="login-form">
              <input
                type="email"
                value={authEmail}
                onChange={(event) => setAuthEmail(event.target.value)}
                placeholder="邮箱登录"
              />
              <button onClick={sendMagicLink}>发送链接</button>
            </div>
          )}
        </div>
      </header>

      {message ? <div className="toast">{message}</div> : null}

      <nav className="tabs">
        {viewItems.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              className={activeView === item.id ? "active" : ""}
              onClick={() => setActiveView(item.id)}
            >
              <Icon size={18} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      <section className="workspace">
        <aside className="sidebar">
          <div className="section-head">
            <h2>技能</h2>
            <span>{state.skills.length}</span>
          </div>
          <div className="skill-form">
            <input
              value={skillForm.name}
              onChange={(event) => setSkillForm({ ...skillForm, name: event.target.value })}
              placeholder="例如：React、英语口语、数据分析"
            />
            <textarea
              value={skillForm.description}
              onChange={(event) =>
                setSkillForm({ ...skillForm, description: event.target.value })
              }
              placeholder="学习目标或备注"
            />
            <label>
              总时长（分钟）
              <input
                type="number"
                min={1}
                value={skillForm.totalMinutes}
                onChange={(event) =>
                  setSkillForm({ ...skillForm, totalMinutes: Number(event.target.value) })
                }
              />
            </label>
            <button className="primary" onClick={createSkill}>
              <Plus size={18} />
              新建 Skill
            </button>
          </div>
          <div className="skill-list">
            {state.skills.map((skill) => (
              <button
                key={skill.id}
                className={selectedSkillId === skill.id ? "skill-item selected" : "skill-item"}
                onClick={() => setSelectedSkillId(skill.id)}
              >
                <strong>{skill.name}</strong>
                <span>
                  {formatMinutes(skill.totalMinutes)} · {skill.visibility === "public" ? "公开" : "私有"}
                </span>
              </button>
            ))}
          </div>
        </aside>

        <div className="main-panel">
          {!selectedSkill ? (
            <EmptyState />
          ) : (
            <>
              {activeView === "study" ? (
                <StudyView
                  skill={selectedSkill}
                  tasks={selectedTasks}
                  totalPlannedMinutes={totalPlannedMinutes}
                  taskForm={taskForm}
                  onTaskFormChange={setTaskForm}
                  onAddTask={addTask}
                  onUpdateSkill={updateSelectedSkill}
                  onDeleteSkill={deleteSelectedSkill}
                  onUpdateTask={updateTask}
                  onDeleteTask={deleteTask}
                  onPublish={publishSelectedSkill}
                  onSync={syncToCloud}
                  bilibiliUrl={`https://search.bilibili.com/all?keyword=${encodeURIComponent(
                    selectedSkill.name,
                  )}`}
                />
              ) : null}

              {activeView === "resources" ? (
                <ResourcesView
                  skill={selectedSkill}
                  tasks={selectedTasks}
                  resources={selectedResources}
                  resourceForm={resourceForm}
                  onResourceFormChange={setResourceForm}
                  onAddResource={() => addResource()}
                  onDeleteResource={deleteResource}
                  onFileUpload={handleFileUpload}
                  selectedTaskName={selectedTaskName}
                />
              ) : null}

              {activeView === "timer" ? (
                <TimerView
                  tasks={selectedTasks}
                  timers={timers}
                  onStart={startTimer}
                  onPause={pauseTimer}
                  onReset={resetTimer}
                />
              ) : null}

              {activeView === "market" ? (
                <MarketView skills={publicSkills} onCopySkill={copyPublicSkill} />
              ) : null}
            </>
          )}
        </div>
      </section>
    </main>
  );
}

function EmptyState() {
  return (
    <div className="empty-state">
      <BookOpen size={40} />
      <h2>先创建一个想学习的技能</h2>
      <p>输入技能名、目标和预计总时长后，就可以拆任务、加资料、开计时。</p>
    </div>
  );
}

type StudyViewProps = {
  skill: Skill;
  tasks: LearningTask[];
  totalPlannedMinutes: number;
  taskForm: { title: string; durationMinutes: number };
  onTaskFormChange: (value: { title: string; durationMinutes: number }) => void;
  onAddTask: () => void;
  onUpdateSkill: (patch: Partial<Skill>) => void;
  onDeleteSkill: () => void;
  onUpdateTask: (taskId: string, patch: Partial<LearningTask>) => void;
  onDeleteTask: (taskId: string) => void;
  onPublish: () => void;
  onSync: () => void;
  bilibiliUrl: string;
};

function StudyView({
  skill,
  tasks,
  totalPlannedMinutes,
  taskForm,
  onTaskFormChange,
  onAddTask,
  onUpdateSkill,
  onDeleteSkill,
  onUpdateTask,
  onDeleteTask,
  onPublish,
  onSync,
  bilibiliUrl,
}: StudyViewProps) {
  const encodedSkill = encodeURIComponent(skill.name);
  const planProgress = Math.max(
    0,
    Math.min(100, Math.round((totalPlannedMinutes / skill.totalMinutes) * 100)),
  );
  const studyLinks: Array<{
    label: string;
    note: string;
    href: string;
    icon: typeof BookOpen;
    tone: string;
  }> = [
    {
      label: "Bilibili",
      note: "课程视频",
      href: bilibiliUrl,
      icon: MonitorPlay,
      tone: "pink",
    },
    {
      label: "GitHub",
      note: "项目与源码",
      href: `https://github.com/search?q=${encodedSkill}&type=repositories`,
      icon: Github,
      tone: "ink",
    },
    {
      label: "MDN",
      note: "开发文档",
      href: `https://developer.mozilla.org/zh-CN/search?q=${encodedSkill}`,
      icon: Code2,
      tone: "blue",
    },
    {
      label: "AI 工具",
      note: "辅助理解",
      href: `https://www.perplexity.ai/search?q=${encodedSkill}`,
      icon: BrainCircuit,
      tone: "gold",
    },
  ];

  return (
    <div className="view-stack">
      <section className="hero-band">
        <div>
          <div className="inline-meta">
            <span>{skill.visibility === "public" ? "公开 Skill" : "私有 Skill"}</span>
            <span>计划 {formatMinutes(skill.totalMinutes)}</span>
            <span>任务 {formatMinutes(totalPlannedMinutes)}</span>
          </div>
          <input
            className="title-input"
            value={skill.name}
            onChange={(event) => onUpdateSkill({ name: event.target.value })}
          />
          <textarea
            className="description-input"
            value={skill.description}
            onChange={(event) => onUpdateSkill({ description: event.target.value })}
            placeholder="写下学习目标、适合人群或进度备注"
          />
        </div>
        <figure className="hero-visual">
          <img src={studyPlanHero} alt="学习计划主题插画" />
          <figcaption>
            <span>计划进度</span>
            <strong>{planProgress}%</strong>
          </figcaption>
        </figure>
        <div className="hero-actions">
          <a className="button ghost" href={bilibiliUrl} target="_blank" rel="noreferrer">
            <Search size={18} />
            搜 Bilibili
          </a>
          <button className="button ghost" onClick={onSync}>
            <RefreshCcw size={18} />
            同步云端
          </button>
          <button className="button ghost" onClick={onPublish}>
            <Share2 size={18} />
            发布
          </button>
          <button className="button danger" onClick={onDeleteSkill}>
            <Trash2 size={18} />
            删除
          </button>
        </div>
      </section>

      <section className="study-link-panel">
        <div className="section-head compact">
          <h2>学习入口</h2>
          <span>{studyLinks.length}</span>
        </div>
        <div className="study-link-grid">
          {studyLinks.map((link) => {
            const Icon = link.icon;
            return (
              <a
                className={`study-link-card ${link.tone}`}
                href={link.href}
                key={link.label}
                target="_blank"
                rel="noreferrer"
              >
                <span className="site-icon">
                  <Icon size={22} />
                </span>
                <span>
                  <strong>{link.label}</strong>
                  <small>{link.note}</small>
                </span>
                <ExternalLink size={16} />
              </a>
            );
          })}
        </div>
      </section>

      <section className="panel-row">
        <div className="task-composer">
          <h2>添加学习任务</h2>
          <input
            value={taskForm.title}
            onChange={(event) => onTaskFormChange({ ...taskForm, title: event.target.value })}
            placeholder="例如：看完第 1-5 集基础课程"
          />
          <label>
            单任务时长（分钟）
            <input
              type="number"
              min={1}
              value={taskForm.durationMinutes}
              onChange={(event) =>
                onTaskFormChange({ ...taskForm, durationMinutes: Number(event.target.value) })
              }
            />
          </label>
          <button className="primary" onClick={onAddTask}>
            <Plus size={18} />
            添加任务
          </button>
        </div>

        <div className="task-list">
          {tasks.length ? (
            tasks.map((task) => (
              <article className="task-item" key={task.id}>
                <button
                  className={task.completed ? "check-button done" : "check-button"}
                  onClick={() => onUpdateTask(task.id, { completed: !task.completed })}
                  title="完成状态"
                >
                  <Check size={16} />
                </button>
                <input
                  value={task.title}
                  onChange={(event) => onUpdateTask(task.id, { title: event.target.value })}
                />
                <input
                  className="number-input"
                  type="number"
                  min={1}
                  value={task.durationMinutes}
                  onChange={(event) =>
                    onUpdateTask(task.id, { durationMinutes: Number(event.target.value) })
                  }
                />
                <span>分钟</span>
                <button className="icon-button" onClick={() => onDeleteTask(task.id)} title="删除任务">
                  <Trash2 size={16} />
                </button>
              </article>
            ))
          ) : (
            <div className="empty-inline">还没有任务，把大目标拆成一个个可计时的小块。</div>
          )}
        </div>
      </section>
    </div>
  );
}

type ResourcesViewProps = {
  skill: Skill;
  tasks: LearningTask[];
  resources: LearningResource[];
  resourceForm: { title: string; url: string; type: ResourceType; taskId: string };
  onResourceFormChange: (value: { title: string; url: string; type: ResourceType; taskId: string }) => void;
  onAddResource: () => void;
  onDeleteResource: (resourceId: string) => void;
  onFileUpload: (file: File | null) => void;
  selectedTaskName: (taskId?: string) => string;
};

function ResourcesView({
  skill,
  tasks,
  resources,
  resourceForm,
  onResourceFormChange,
  onAddResource,
  onDeleteResource,
  onFileUpload,
  selectedTaskName,
}: ResourcesViewProps) {
  return (
    <div className="view-stack">
      <section className="section-title">
        <div>
          <p className="eyebrow">资料库</p>
          <h2>{skill.name}</h2>
        </div>
        <label className="upload-button">
          <Upload size={18} />
          上传 Word / PDF
          <input
            type="file"
            accept=".pdf,.doc,.docx,.ppt,.pptx,.txt"
            onChange={(event) => onFileUpload(event.target.files?.[0] ?? null)}
          />
        </label>
      </section>

      <section className="resource-composer">
        <select
          value={resourceForm.type}
          onChange={(event) =>
            onResourceFormChange({ ...resourceForm, type: event.target.value as ResourceType })
          }
        >
          {Object.entries(resourceLabels).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <input
          value={resourceForm.title}
          onChange={(event) => onResourceFormChange({ ...resourceForm, title: event.target.value })}
          placeholder="资料标题"
        />
        <input
          value={resourceForm.url}
          onChange={(event) => onResourceFormChange({ ...resourceForm, url: event.target.value })}
          placeholder="视频、网页或文档链接"
        />
        <select
          value={resourceForm.taskId}
          onChange={(event) => onResourceFormChange({ ...resourceForm, taskId: event.target.value })}
        >
          <option value="">关联整个 Skill</option>
          {tasks.map((task) => (
            <option key={task.id} value={task.id}>
              {task.title}
            </option>
          ))}
        </select>
        <button className="primary" onClick={onAddResource}>
          <Plus size={18} />
          添加资料
        </button>
      </section>

      <section className="resource-grid">
        {resources.length ? (
          resources.map((resource) => (
            <article className="resource-card" key={resource.id}>
              <div className="resource-icon">
                {resource.type === "video" || resource.type === "web" ? (
                  <LinkIcon size={22} />
                ) : (
                  <FileText size={22} />
                )}
              </div>
              <div>
                <span>{resourceLabels[resource.type]}</span>
                <h3>{resource.title}</h3>
                <p>{selectedTaskName(resource.taskId)}</p>
                {resource.url ? (
                  <a href={resource.url} target="_blank" rel="noreferrer">
                    打开资料
                  </a>
                ) : null}
              </div>
              <button className="icon-button" onClick={() => onDeleteResource(resource.id)} title="删除资料">
                <Trash2 size={16} />
              </button>
            </article>
          ))
        ) : (
          <div className="empty-inline">还没有资料，可以先从 Bilibili 搜索课程，再把链接保存到这里。</div>
        )}
      </section>
    </div>
  );
}

type TimerViewProps = {
  tasks: LearningTask[];
  timers: Record<string, TimerSnapshot>;
  onStart: (task: LearningTask) => void;
  onPause: (taskId: string) => void;
  onReset: (task: LearningTask) => void;
};

function TimerView({ tasks, timers, onStart, onPause, onReset }: TimerViewProps) {
  return (
    <div className="view-stack">
      <section className="section-title">
        <div>
          <p className="eyebrow">倒计时</p>
          <h2>单任务学习计时</h2>
        </div>
        <div className="notification-note">
          <Bell size={16} />
          时间到后会弹窗提醒
        </div>
      </section>
      <section className="timer-grid">
        {tasks.length ? (
          tasks.map((task) => {
            const timer = timers[task.id];
            const remainingSeconds = timer?.remainingSeconds ?? minutesToSeconds(task.durationMinutes);
            return (
              <article className={timer?.running ? "timer-card running" : "timer-card"} key={task.id}>
                <span>{task.completed ? "已完成" : "进行中"}</span>
                <h3>{task.title}</h3>
                <strong>{formatClock(remainingSeconds)}</strong>
                <p>计划 {formatMinutes(task.durationMinutes)}</p>
                <div className="timer-actions">
                  <button className="primary" onClick={() => onStart(task)}>
                    <Play size={18} />
                    开始
                  </button>
                  <button className="button ghost" onClick={() => onPause(task.id)}>
                    <Pause size={18} />
                    暂停
                  </button>
                  <button className="button ghost" onClick={() => onReset(task)}>
                    <RefreshCcw size={18} />
                    重置
                  </button>
                </div>
              </article>
            );
          })
        ) : (
          <div className="empty-inline">先在“我的学习”里添加任务，再开始倒计时。</div>
        )}
      </section>
    </div>
  );
}

type MarketViewProps = {
  skills: Skill[];
  onCopySkill: (skill: Skill) => void;
};

function MarketView({ skills, onCopySkill }: MarketViewProps) {
  return (
    <div className="view-stack">
      <section className="section-title">
        <div>
          <p className="eyebrow">公开模板</p>
          <h2>Skill 广场</h2>
        </div>
      </section>
      <section className="market-grid">
        {skills.length ? (
          skills.map((skill) => (
            <article className="market-card" key={skill.id}>
              <span>{skill.ownerName || "匿名用户"}</span>
              <h3>{skill.name}</h3>
              <p>{skill.description || "这个 Skill 还没有描述。"}</p>
              <div className="market-footer">
                <strong>{formatMinutes(skill.totalMinutes)}</strong>
                <button className="primary" onClick={() => onCopySkill(skill)}>
                  <Copy size={18} />
                  复制
                </button>
              </div>
            </article>
          ))
        ) : (
          <div className="empty-inline">还没有公开 Skill。发布自己的学习计划后会出现在这里。</div>
        )}
      </section>
    </div>
  );
}

export default App;
