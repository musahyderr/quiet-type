import { openUrl } from "@tauri-apps/plugin-opener";
import React from "react";
import { useTranslation } from "react-i18next";
import { FlaskConical, Sparkles } from "lucide-react";
import {
  TalkIcon,
  HistoryIcon,
  VoicesIcon,
  SettingsIcon,
  AboutIcon,
} from "./icons/QtIcons";
import HandyTextLogo from "./icons/HandyTextLogo";
import { useSettings } from "../hooks/useSettings";
import {
  GeneralSettings,
  AdvancedSettings,
  HistorySettings,
  AboutSettings,
  PostProcessingSettings,
  ModelsSettings,
} from "./settings";

const CONTRIBUTE_URL = "https://buymeacoffee.com/hydersyed";
const FEEDBACK_URL =
  "mailto:musahyder7@gmail.com?subject=Quiet%20Type%20feedback";
const DOWNLOAD_URL = "https://github.com/musahyderr/quiet-type/releases/latest";
const open = (url: string) => () => openUrl(url).catch(console.error);

export type SidebarSection = keyof typeof SECTIONS_CONFIG;

interface IconProps {
  width?: number | string;
  height?: number | string;
  size?: number | string;
  className?: string;
  [key: string]: any;
}

interface SectionConfig {
  labelKey: string;
  icon: React.ComponentType<IconProps>;
  /** `null` when App renders the section itself (Debug, with its handlers). */
  component: React.ComponentType | null;
  enabled: (settings: any) => boolean;
}

export const SECTIONS_CONFIG = {
  general: {
    labelKey: "sidebar.general",
    icon: TalkIcon,
    component: GeneralSettings,
    enabled: () => true,
  },
  history: {
    labelKey: "sidebar.history",
    icon: HistoryIcon,
    component: HistorySettings,
    enabled: () => true,
  },
  models: {
    labelKey: "sidebar.models",
    icon: VoicesIcon,
    component: ModelsSettings,
    enabled: () => true,
  },
  advanced: {
    labelKey: "sidebar.advanced",
    icon: SettingsIcon,
    component: AdvancedSettings,
    enabled: () => true,
  },
  postprocessing: {
    labelKey: "sidebar.postProcessing",
    icon: Sparkles,
    component: PostProcessingSettings,
    enabled: (settings) => settings?.post_process_enabled ?? false,
  },
  debug: {
    labelKey: "sidebar.debug",
    icon: FlaskConical,
    component: null,
    enabled: (settings) => settings?.debug_mode ?? false,
  },
  about: {
    labelKey: "sidebar.about",
    icon: AboutIcon,
    component: AboutSettings,
    enabled: () => true,
  },
} as const satisfies Record<string, SectionConfig>;

interface SidebarProps {
  activeSection: SidebarSection;
  onSectionChange: (section: SidebarSection) => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeSection,
  onSectionChange,
}) => {
  const { t } = useTranslation();
  const { settings } = useSettings();

  const availableSections = Object.entries(SECTIONS_CONFIG)
    .filter(([_, config]) => config.enabled(settings))
    .map(([id, config]) => ({ id: id as SidebarSection, ...config }));

  // Quiet Type: a quiet left column. Numbered words, no icons; the open
  // section gets its accent and a fading line. A small way to contribute sits
  // at the bottom.
  return (
    <nav className="qt-rail" aria-label="Sections">
      <HandyTextLogo width={112} className="qt-rail-logo" />
      <ol className="qt-rail-list">
        {availableSections.map((section, i) => {
          const isActive = activeSection === section.id;
          return (
            <li key={section.id}>
              <button
                type="button"
                aria-current={isActive ? "page" : undefined}
                className="qt-rail-item"
                onClick={() => onSectionChange(section.id)}
              >
                <span className="qt-rail-num">
                  {String(i + 1).padStart(2, "0")}
                </span>
                {t(section.labelKey)}
              </button>
            </li>
          );
        })}
      </ol>
      <button
        type="button"
        className="qt-contribute"
        onClick={open(CONTRIBUTE_URL)}
      >
        <span aria-hidden="true">♥</span>
        {t("sidebar.contribute")}
      </button>
      <div className="qt-rail-links">
        <button type="button" onClick={open(FEEDBACK_URL)}>
          {t("sidebar.feedback")}
        </button>
        <button type="button" onClick={open(DOWNLOAD_URL)}>
          {t("sidebar.download")}
        </button>
      </div>
    </nav>
  );
};
