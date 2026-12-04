// Orbit: three glass tiles on the Talk page showing, at a glance, the key you
// hold, the language and voice in use, and the microphone.
import React from "react";
import { useSettings } from "../../hooks/useSettings";

const LANGUAGES: Record<string, string> = {
  auto: "Detect automatically",
  en: "English",
  hi: "Hindi",
  ur: "Urdu",
};

function keyLabel(binding: string | undefined): string {
  if (!binding) return "Not set";
  const word = (k: string) =>
    ({
      ctrl: "Ctrl",
      alt: "Alt",
      shift: "Shift",
      space: "Space",
      escape: "Esc",
      option: "Option",
      cmd: "Cmd",
    })[k] ?? k.charAt(0).toUpperCase() + k.slice(1);
  // "ctrl_right" reads as "Right Ctrl", matching the key picker.
  return binding
    .split("+")
    .map((part) => {
      const m = part.match(/^(\w+?)_(left|right)$/);
      return m
        ? `${m[2] === "right" ? "Right" : "Left"} ${word(m[1])}`
        : word(part);
    })
    .join(" + ");
}

function voiceLabel(modelId: string | undefined): string {
  if (!modelId) return "None chosen yet";
  const id = modelId.toLowerCase();
  if (id.includes("parakeet")) return "Parakeet, fast English";
  if (id.includes("whisper-small")) return "Whisper small, many languages";
  if (id.includes("whisper")) return "Whisper, many languages";
  if (id.includes("moonshine")) return "Moonshine, light English";
  return modelId.split("/").pop() ?? modelId;
}

const Tile: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div className="orbit-tile">
    <div className="orbit-tile-label">{label}</div>
    <div className="orbit-tile-value">{value}</div>
  </div>
);

const OrbitGlance: React.FC = () => {
  const { getSetting } = useSettings();
  const bindings = getSetting("bindings") as
    | Record<string, { current_binding?: string }>
    | undefined;
  const language =
    (getSetting("selected_language") as string | undefined) ?? "auto";
  const microphone = getSetting("selected_microphone") as
    | string
    | null
    | undefined;
  const model = getSetting("selected_model") as string | undefined;
  return (
    <div className="orbit-glance">
      <Tile
        label="Hold to talk"
        value={keyLabel(bindings?.transcribe?.current_binding)}
      />
      <Tile
        label="Language and voice"
        value={`${LANGUAGES[language] ?? language} · ${voiceLabel(model)}`}
      />
      <Tile
        label="Listening with"
        value={
          microphone && microphone !== "default"
            ? microphone
            : "Default microphone"
        }
      />
    </div>
  );
};

export default OrbitGlance;
