export interface ThemeColors {
  primary: string;
  primaryHover: string;
  primaryText: string;
  secondary: string;
  secondaryHover: string;
  accent: string;
  sidebarBg: string;
  sidebarText: string;
  sidebarActive: string;
  sidebarActiveText: string;
  headerBg: string;
  cardBg: string;
  bodyBg: string;
  border: string;
  text: string;
  textMuted: string;
  success: string;
  warning: string;
  danger: string;
}

export interface AppTheme {
  id: string;
  name: string;
  description: string;
  isDark: boolean;
  colors: ThemeColors;
  fontFamily: string;
  fontLabel: string;
  posLayout: "classic" | "mirrored";
  density: "compact" | "normal";
  radiusScale: "sharp" | "rounded" | "pill";
}

const RADIUS_MAP = {
  sharp:   { sm: "3px",   base: "6px",    lg: "10px",   xl: "12px",   "2xl": "14px", full: "6px"  },
  rounded: { sm: "6px",   base: "10px",   lg: "14px",   xl: "16px",   "2xl": "20px", full: "999px" },
  pill:    { sm: "8px",   base: "14px",   lg: "18px",   xl: "22px",   "2xl": "28px", full: "999px" },
};

export const THEMES: AppTheme[] = [
  // ─── Klasikler ─────────────────────────────────────────
  {
    id: "default-light",
    name: "Klasik Açık",
    description: "Sade, temiz ve profesyonel",
    isDark: false,
    fontFamily: "'Segoe UI', 'Helvetica Neue', Arial, sans-serif",
    fontLabel: "Segoe UI",
    posLayout: "classic",
    density: "normal",
    radiusScale: "pill",
    colors: {
      primary: "#1D1D1F", primaryHover: "#333336", primaryText: "#FFFFFF",
      secondary: "#F5F5F7", secondaryHover: "#E8E8EA", accent: "#3B82F6",
      sidebarBg: "#FFFFFF", sidebarText: "#6B7280", sidebarActive: "#1D1D1F", sidebarActiveText: "#FFFFFF",
      headerBg: "#FFFFFF", cardBg: "#FFFFFF", bodyBg: "#FBFBFD", border: "#E5E7EB",
      text: "#1D1D1F", textMuted: "#6B7280",
      success: "#10B981", warning: "#F59E0B", danger: "#EF4444",
    },
  },
  {
    id: "default-dark",
    name: "Klasik Koyu",
    description: "Göz yormayan derin gece teması",
    isDark: true,
    fontFamily: "'Segoe UI', 'Helvetica Neue', Arial, sans-serif",
    fontLabel: "Segoe UI",
    posLayout: "classic",
    density: "normal",
    radiusScale: "rounded",
    colors: {
      primary: "#FFFFFF", primaryHover: "#E2E8F0", primaryText: "#0F172A",
      secondary: "#1E293B", secondaryHover: "#334155", accent: "#60A5FA",
      sidebarBg: "#0F172A", sidebarText: "#94A3B8", sidebarActive: "#FFFFFF", sidebarActiveText: "#0F172A",
      headerBg: "#0F172A", cardBg: "#1E293B", bodyBg: "#020617", border: "#1E293B",
      text: "#F1F5F9", textMuted: "#94A3B8",
      success: "#34D399", warning: "#FBBF24", danger: "#F87171",
    },
  },
  {
    id: "ocean",
    name: "Okyanus",
    description: "Mavi tonlarında sakin ve profesyonel",
    isDark: false,
    fontFamily: "'Segoe UI', 'Helvetica Neue', Arial, sans-serif",
    fontLabel: "Segoe UI",
    posLayout: "classic",
    density: "normal",
    radiusScale: "rounded",
    colors: {
      primary: "#0369A1", primaryHover: "#0284C7", primaryText: "#FFFFFF",
      secondary: "#E0F2FE", secondaryHover: "#BAE6FD", accent: "#0EA5E9",
      sidebarBg: "#0C4A6E", sidebarText: "#BAE6FD", sidebarActive: "#FFFFFF", sidebarActiveText: "#0C4A6E",
      headerBg: "#FFFFFF", cardBg: "#FFFFFF", bodyBg: "#F0F9FF", border: "#BAE6FD",
      text: "#0C4A6E", textMuted: "#0369A1",
      success: "#10B981", warning: "#F59E0B", danger: "#EF4444",
    },
  },
  {
    id: "forest",
    name: "Orman",
    description: "Yeşil doğa tonları, huzur verir",
    isDark: false,
    fontFamily: "'Segoe UI', 'Helvetica Neue', Arial, sans-serif",
    fontLabel: "Segoe UI",
    posLayout: "classic",
    density: "normal",
    radiusScale: "rounded",
    colors: {
      primary: "#166534", primaryHover: "#15803D", primaryText: "#FFFFFF",
      secondary: "#DCFCE7", secondaryHover: "#BBF7D0", accent: "#22C55E",
      sidebarBg: "#14532D", sidebarText: "#BBF7D0", sidebarActive: "#FFFFFF", sidebarActiveText: "#14532D",
      headerBg: "#FFFFFF", cardBg: "#FFFFFF", bodyBg: "#F0FDF4", border: "#BBF7D0",
      text: "#14532D", textMuted: "#166534",
      success: "#22C55E", warning: "#EAB308", danger: "#DC2626",
    },
  },
  {
    id: "sunset",
    name: "Gün Batımı",
    description: "Sıcak turuncu enerji dolu",
    isDark: false,
    fontFamily: "'Trebuchet MS', 'Verdana', Geneva, sans-serif",
    fontLabel: "Trebuchet MS",
    posLayout: "classic",
    density: "normal",
    radiusScale: "pill",
    colors: {
      primary: "#C2410C", primaryHover: "#EA580C", primaryText: "#FFFFFF",
      secondary: "#FFF7ED", secondaryHover: "#FFEDD5", accent: "#F97316",
      sidebarBg: "#7C2D12", sidebarText: "#FED7AA", sidebarActive: "#FFFFFF", sidebarActiveText: "#7C2D12",
      headerBg: "#FFFFFF", cardBg: "#FFFFFF", bodyBg: "#FFFBF5", border: "#FDBA74",
      text: "#7C2D12", textMuted: "#C2410C",
      success: "#16A34A", warning: "#EAB308", danger: "#DC2626",
    },
  },
  {
    id: "purple",
    name: "Mor Şıklık",
    description: "Lavanta ve mor, zarif ve modern",
    isDark: false,
    fontFamily: "'Segoe UI', 'Helvetica Neue', Arial, sans-serif",
    fontLabel: "Segoe UI",
    posLayout: "classic",
    density: "normal",
    radiusScale: "pill",
    colors: {
      primary: "#7C3AED", primaryHover: "#8B5CF6", primaryText: "#FFFFFF",
      secondary: "#F5F3FF", secondaryHover: "#EDE9FE", accent: "#A78BFA",
      sidebarBg: "#4C1D95", sidebarText: "#DDD6FE", sidebarActive: "#FFFFFF", sidebarActiveText: "#4C1D95",
      headerBg: "#FFFFFF", cardBg: "#FFFFFF", bodyBg: "#FAF5FF", border: "#DDD6FE",
      text: "#4C1D95", textMuted: "#6D28D9",
      success: "#10B981", warning: "#F59E0B", danger: "#EF4444",
    },
  },
  {
    id: "midnight",
    name: "Gece Mavisi",
    description: "Derin mavi, ekrana uzun bakan için",
    isDark: true,
    fontFamily: "'Segoe UI', 'Helvetica Neue', Arial, sans-serif",
    fontLabel: "Segoe UI",
    posLayout: "classic",
    density: "compact",
    radiusScale: "rounded",
    colors: {
      primary: "#818CF8", primaryHover: "#A5B4FC", primaryText: "#1E1B4B",
      secondary: "#1E1B4B", secondaryHover: "#312E81", accent: "#6366F1",
      sidebarBg: "#0F0E2A", sidebarText: "#A5B4FC", sidebarActive: "#818CF8", sidebarActiveText: "#0F0E2A",
      headerBg: "#1E1B4B", cardBg: "#1E1B4B", bodyBg: "#0F0E2A", border: "#312E81",
      text: "#E0E7FF", textMuted: "#A5B4FC",
      success: "#34D399", warning: "#FBBF24", danger: "#FB7185",
    },
  },
  {
    id: "rose",
    name: "Gül Pembesi",
    description: "Yumuşak pembe, şık ve zarif",
    isDark: false,
    fontFamily: "'Trebuchet MS', 'Verdana', Geneva, sans-serif",
    fontLabel: "Trebuchet MS",
    posLayout: "classic",
    density: "normal",
    radiusScale: "pill",
    colors: {
      primary: "#BE185D", primaryHover: "#DB2777", primaryText: "#FFFFFF",
      secondary: "#FFF1F2", secondaryHover: "#FFE4E6", accent: "#F43F5E",
      sidebarBg: "#881337", sidebarText: "#FECDD3", sidebarActive: "#FFFFFF", sidebarActiveText: "#881337",
      headerBg: "#FFFFFF", cardBg: "#FFFFFF", bodyBg: "#FFF5F7", border: "#FECDD3",
      text: "#881337", textMuted: "#BE185D",
      success: "#10B981", warning: "#F59E0B", danger: "#E11D48",
    },
  },

  // ─── Yeni Temalar ─────────────────────────────────────────
  {
    id: "terminal",
    name: "Terminal",
    description: "Retro hacker ruhu, yeşil ışıltı",
    isDark: true,
    fontFamily: "'Consolas', 'Courier New', 'Lucida Console', monospace",
    fontLabel: "Monospace",
    posLayout: "classic",
    density: "compact",
    radiusScale: "sharp",
    colors: {
      primary: "#00ff88", primaryHover: "#00cc6a", primaryText: "#0d1117",
      secondary: "#161b22", secondaryHover: "#21262d", accent: "#00ff88",
      sidebarBg: "#010409", sidebarText: "#58a65c", sidebarActive: "#00ff88", sidebarActiveText: "#010409",
      headerBg: "#0d1117", cardBg: "#161b22", bodyBg: "#0d1117", border: "#30363d",
      text: "#e6edf3", textMuted: "#58a65c",
      success: "#00ff88", warning: "#e3b341", danger: "#ff4d4f",
    },
  },
  {
    id: "moderno",
    name: "Moderno",
    description: "Saf beyaz, sıfır dikkat dağıtıcı",
    isDark: false,
    fontFamily: "'Segoe UI Variable', 'Segoe UI', system-ui, -apple-system, sans-serif",
    fontLabel: "System UI",
    posLayout: "classic",
    density: "normal",
    radiusScale: "pill",
    colors: {
      primary: "#6366F1", primaryHover: "#4F46E5", primaryText: "#FFFFFF",
      secondary: "#F5F3FF", secondaryHover: "#EDE9FE", accent: "#8B5CF6",
      sidebarBg: "#18181B", sidebarText: "#A1A1AA", sidebarActive: "#6366F1", sidebarActiveText: "#FFFFFF",
      headerBg: "#FFFFFF", cardBg: "#FFFFFF", bodyBg: "#FAFAFC", border: "#E4E4E7",
      text: "#18181B", textMuted: "#71717A",
      success: "#22C55E", warning: "#F59E0B", danger: "#EF4444",
    },
  },
  {
    id: "kasyer-pro",
    name: "Kasyer Pro",
    description: "Büyük yazılar, yüksek kontrast, kasiyere özel",
    isDark: true,
    fontFamily: "'Tahoma', 'Geneva', 'Verdana', sans-serif",
    fontLabel: "Tahoma",
    posLayout: "mirrored",
    density: "normal",
    radiusScale: "rounded",
    colors: {
      primary: "#FACC15", primaryHover: "#EAB308", primaryText: "#0A0A0A",
      secondary: "#1C1C1E", secondaryHover: "#2C2C2E", accent: "#FACC15",
      sidebarBg: "#0A0A0A", sidebarText: "#A0A0A0", sidebarActive: "#FACC15", sidebarActiveText: "#0A0A0A",
      headerBg: "#1C1C1E", cardBg: "#1C1C1E", bodyBg: "#000000", border: "#3A3A3C",
      text: "#F5F5F5", textMuted: "#A0A0A0",
      success: "#34D399", warning: "#FACC15", danger: "#F87171",
    },
  },
  {
    id: "karamel",
    name: "Sıcak Karamel",
    description: "Kahve dükkanı sıcaklığı, rahat palet",
    isDark: false,
    fontFamily: "'Trebuchet MS', 'Verdana', Geneva, sans-serif",
    fontLabel: "Trebuchet MS",
    posLayout: "classic",
    density: "normal",
    radiusScale: "pill",
    colors: {
      primary: "#92400E", primaryHover: "#B45309", primaryText: "#FFFBEB",
      secondary: "#FEF3C7", secondaryHover: "#FDE68A", accent: "#D97706",
      sidebarBg: "#451A03", sidebarText: "#FCD34D", sidebarActive: "#F59E0B", sidebarActiveText: "#451A03",
      headerBg: "#FFFBEB", cardBg: "#FFFBEB", bodyBg: "#FFF8E7", border: "#FDE68A",
      text: "#451A03", textMuted: "#92400E",
      success: "#059669", warning: "#D97706", danger: "#DC2626",
    },
  },
  {
    id: "neon-gece",
    name: "Neon Gece",
    description: "Karanlık zemin, mor ışıltı, POS sağda",
    isDark: true,
    fontFamily: "'Segoe UI', 'Helvetica Neue', Arial, sans-serif",
    fontLabel: "Segoe UI",
    posLayout: "mirrored",
    density: "compact",
    radiusScale: "rounded",
    colors: {
      primary: "#E040FB", primaryHover: "#CE39E0", primaryText: "#1A0025",
      secondary: "#1A0030", secondaryHover: "#280040", accent: "#E040FB",
      sidebarBg: "#0D0015", sidebarText: "#B06FC4", sidebarActive: "#E040FB", sidebarActiveText: "#0D0015",
      headerBg: "#1A0030", cardBg: "#1A0030", bodyBg: "#0D0015", border: "#3B1055",
      text: "#F3E6FF", textMuted: "#B06FC4",
      success: "#00E5C0", warning: "#FFD600", danger: "#FF4081",
    },
  },
];

export function applyTheme(theme: AppTheme, customColors?: Partial<ThemeColors>) {
  const colors = customColors ? { ...theme.colors, ...customColors } : theme.colors;
  const root = document.documentElement;

  root.style.setProperty("--theme-primary", colors.primary);
  root.style.setProperty("--theme-primary-hover", colors.primaryHover);
  root.style.setProperty("--theme-primary-text", colors.primaryText);
  root.style.setProperty("--theme-secondary", colors.secondary);
  root.style.setProperty("--theme-secondary-hover", colors.secondaryHover);
  root.style.setProperty("--theme-accent", colors.accent);
  root.style.setProperty("--theme-sidebar-bg", colors.sidebarBg);
  root.style.setProperty("--theme-sidebar-text", colors.sidebarText);
  root.style.setProperty("--theme-sidebar-active", colors.sidebarActive);
  root.style.setProperty("--theme-sidebar-active-text", colors.sidebarActiveText);
  root.style.setProperty("--theme-header-bg", colors.headerBg);
  root.style.setProperty("--theme-card-bg", colors.cardBg);
  root.style.setProperty("--theme-body-bg", colors.bodyBg);
  root.style.setProperty("--theme-border", colors.border);
  root.style.setProperty("--theme-text", colors.text);
  root.style.setProperty("--theme-text-muted", colors.textMuted);
  root.style.setProperty("--theme-success", colors.success);
  root.style.setProperty("--theme-warning", colors.warning);
  root.style.setProperty("--theme-danger", colors.danger);

  // Font
  root.style.setProperty("--theme-font-family", theme.fontFamily);

  // Border radius
  const r = RADIUS_MAP[theme.radiusScale];
  root.style.setProperty("--theme-radius-sm",  r.sm);
  root.style.setProperty("--theme-radius",     r.base);
  root.style.setProperty("--theme-radius-lg",  r.lg);
  root.style.setProperty("--theme-radius-xl",  r.xl);
  root.style.setProperty("--theme-radius-2xl", r["2xl"]);
  root.style.setProperty("--theme-radius-full",r.full);

  // Density attribute on body
  document.body.setAttribute("data-density", theme.density);

  // Tailwind class-based dark mode
  root.classList.toggle('dark', theme.isDark);
}

export interface ThemeConfig {
  themeId: string;
  customColors?: Partial<ThemeColors>;
}
