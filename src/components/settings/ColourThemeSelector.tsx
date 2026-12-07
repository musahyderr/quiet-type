import React, { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { SettingContainer } from "../ui/SettingContainer";
import { paintSceneStill } from "@/lib/qtShaders";
import {
  QT_THEME_IDS,
  setQtTheme,
  useQtTheme,
  type QtTheme,
} from "@/lib/qtTheme";

interface ColourThemeSelectorProps {
  descriptionMode?: "inline" | "tooltip";
  grouped?: boolean;
}

/** A small picture of the theme's scene; Original shows the plain dark glass. */
const ThemeCard: React.FC<{ id: QtTheme; picked: boolean; name: string }> = ({
  id,
  picked,
  name,
}) => {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    if (id === "prism" || !cv) return;
    // Paint when the card has a size, and again whenever it changes.
    const ro = new ResizeObserver(() => paintSceneStill(cv, id));
    ro.observe(cv);
    return () => ro.disconnect();
  }, [id]);
  return (
    <button
      type="button"
      role="radio"
      aria-checked={picked}
      className="qt-theme-card"
      data-theme-card={id}
      onClick={() => setQtTheme(id)}
    >
      <span className="qt-theme-art">
        {id !== "prism" && <canvas ref={ref} aria-hidden="true" />}
      </span>
      <span className="qt-theme-name">{name}</span>
    </button>
  );
};

/** The website's colour themes as picture cards; each changes the whole look. */
export const ColourThemeSelector: React.FC<ColourThemeSelectorProps> =
  React.memo(({ descriptionMode = "tooltip", grouped = false }) => {
    const { t } = useTranslation();
    const current = useQtTheme();
    return (
      <SettingContainer
        title={t("colourTheme.title")}
        description={t("colourTheme.description")}
        descriptionMode={descriptionMode}
        grouped={grouped}
        layout="stacked"
      >
        <div
          className="qt-theme-cards"
          role="radiogroup"
          aria-label={t("colourTheme.title")}
        >
          {QT_THEME_IDS.map((id) => (
            <ThemeCard
              key={id}
              id={id}
              picked={current === id}
              name={t(`colourTheme.options.${id}`)}
            />
          ))}
        </div>
      </SettingContainer>
    );
  });

ColourThemeSelector.displayName = "ColourThemeSelector";
