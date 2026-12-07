// Quiet Type: licences and credits that must travel with the app (MIT for Handy,
// CC-BY-4.0 for NVIDIA's Parakeet, Apache-2.0 for Whisper and SpeechBrain, OFL
// for the fonts, and every bundled library).
import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { BaseDirectory, readTextFile } from "@tauri-apps/plugin-fs";
import { SettingsGroup } from "../../ui/SettingsGroup";
import { SettingContainer } from "../../ui/SettingContainer";
import { Button } from "../../ui/Button";

const NOTICES_FILE = "resources/THIRD_PARTY_NOTICES.txt";

export const Licenses: React.FC = () => {
  const { t } = useTranslation();
  const [notices, setNotices] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  const showNotices = async () => {
    try {
      setNotices(
        await readTextFile(NOTICES_FILE, { baseDir: BaseDirectory.Resource }),
      );
    } catch (error) {
      console.error("Failed to read licence notices:", error);
      setFailed(true);
    }
  };

  const credits = ["handy", "models", "fonts"] as const;

  return (
    <SettingsGroup title={t("settings.about.licenses.title")}>
      {credits.map((key) => (
        <SettingContainer
          key={key}
          title={t(`settings.about.licenses.${key}.title`)}
          description={t(`settings.about.licenses.${key}.description`)}
          grouped={true}
          layout="stacked"
        >
          <div className="text-sm text-ink-3">
            {t(`settings.about.licenses.${key}.details`)}
          </div>
        </SettingContainer>
      ))}
      <SettingContainer
        title={t("settings.about.licenses.notices.title")}
        description={t("settings.about.licenses.notices.description")}
        grouped={true}
        layout="stacked"
      >
        {notices === null ? (
          <div className="flex items-center gap-3">
            <Button variant="secondary" size="sm" onClick={showNotices}>
              {t("settings.about.licenses.notices.show")}
            </Button>
            {failed && (
              <span className="text-sm text-ink-3">
                {t("settings.about.licenses.notices.error")}
              </span>
            )}
          </div>
        ) : (
          <pre className="max-h-80 overflow-auto whitespace-pre-wrap text-xs text-ink-3 select-text">
            {notices}
          </pre>
        )}
      </SettingContainer>
    </SettingsGroup>
  );
};
