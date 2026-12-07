import React from "react";
import { useTranslation } from "react-i18next";
import { SettingContainer } from "../ui/SettingContainer";
import {
  getQtTheme,
  QT_THEME_IDS,
  QT_THEMES,
  setQtTheme,
  type QtTheme,
} from "@/lib/qtTheme";

interface ColourThemeSelectorProps {
  descriptionMode?: "inline" | "tooltip";
  grouped?: boolean;
}

/** The website's colour themes as small swatches; each sets the page accents. */
export const ColourThemeSelector: React.FC<ColourThemeSelectorProps> =
  React.memo(({ descriptionMode = "tooltip", grouped = false }) => {
    const { t } = useTranslation();
    const [current, setCurrent] = React.useState<QtTheme>(getQtTheme);

    return (
      <SettingContainer
        title={t("colourTheme.title")}
        description={t("colourTheme.description")}
        descriptionMode={descriptionMode}
        grouped={grouped}
      >
        <div
          className="qt-swatches"
          role="radiogroup"
          aria-label={t("colourTheme.title")}
        >
          {QT_THEME_IDS.map((id) => {
            const [a, b, c] = QT_THEMES[id];
            const name = t(`colourTheme.options.${id}`);
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={current === id}
                aria-label={name}
                title={name}
                className="qt-swatch"
                style={{
                  background: `conic-gradient(${a} 0 33%, ${b} 0 66%, ${c} 0)`,
                }}
                onClick={() => {
                  setQtTheme(id);
                  setCurrent(id);
                }}
              />
            );
          })}
        </div>
      </SettingContainer>
    );
  });

ColourThemeSelector.displayName = "ColourThemeSelector";
