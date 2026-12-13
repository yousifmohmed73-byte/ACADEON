export const TOOL_IDS = [
  "questionSolver",
  "aiTutor",
  "summarizer",
  "flashcards",
  "examGenerator",
  "tofas",
] as const;

export type ToolId = (typeof TOOL_IDS)[number];

export type ToolAccess = "free" | "paid";

export type ToolSetting = {
  id: ToolId;
  name: string;
  description: string;
  enabled: boolean;
  access: ToolAccess;
  price: number;
  usageLimit: number;
};

export const DEFAULT_TOOL_SETTINGS: ToolSetting[] = [
  {
    id: "questionSolver",
    name: "حل الأسئلة",
    description: "حل الأسئلة المكتوبة أو المصورة.",
    enabled: true,
    access: "free",
    price: 0,
    usageLimit: 0,
  },
  {
    id: "aiTutor",
    name: "AI Tutor",
    description: "مساعد تعليمي للشرح والتدريب.",
    enabled: true,
    access: "free",
    price: 0,
    usageLimit: 0,
  },
  {
    id: "summarizer",
    name: "التلخيص الذكي",
    description: "تلخيص المحتوى وتنظيم أهم النقاط.",
    enabled: true,
    access: "free",
    price: 0,
    usageLimit: 0,
  },
  {
    id: "flashcards",
    name: "البطاقات التعليمية",
    description: "تحويل المعلومات إلى بطاقات للمراجعة.",
    enabled: true,
    access: "free",
    price: 0,
    usageLimit: 0,
  },
  {
    id: "examGenerator",
    name: "إنشاء امتحان",
    description: "إنشاء امتحانات تدريبية متنوعة.",
    enabled: true,
    access: "free",
    price: 0,
    usageLimit: 0,
  },
  {
    id: "tofas",
    name: "TOFAS",
    description: "مساعد لحل الأسئلة فقط دون شرح أو دروس.",
    enabled: true,
    access: "free",
    price: 0,
    usageLimit: 0,
  },
];
