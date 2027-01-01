import { Label, ListBox, Select } from "@heroui/react";
import { useTranslation } from "react-i18next";

export type StreamResolutionPreset = "720p" | "1080p" | "1440p";
export type StreamFpsPreset = 30 | 60;

interface StreamQualityControlsProps {
  resolution: StreamResolutionPreset;
  fps: StreamFpsPreset;
  onResolutionChange: (resolution: StreamResolutionPreset) => void;
  onFpsChange: (fps: StreamFpsPreset) => void;
  disabled?: boolean;
}

export function StreamQualityControls({
  resolution,
  fps,
  onResolutionChange,
  onFpsChange,
  disabled = false,
}: StreamQualityControlsProps) {
  const { t } = useTranslation();

  return (
    <div className="grid grid-cols-2 gap-2 rounded-lg border border-default-200/70 bg-default-50/30 p-2">
      <Select
        isDisabled={disabled}
        value={resolution}
        className="text-xs"
        onChange={(value) => {
          if (value === "720p" || value === "1080p" || value === "1440p") {
            onResolutionChange(value);
          }
        }}>
        <Label>{t("friends.cloudStreams.resolution")}</Label>
        <Select.Trigger>
          <Select.Value />
          <Select.Indicator />
        </Select.Trigger>
        <Select.Popover>
          <ListBox>
            <ListBox.Item id="720p" textValue="720p">
              720p
              <ListBox.ItemIndicator />
            </ListBox.Item>
            <ListBox.Item id="1080p" textValue="1080p">
              1080p
              <ListBox.ItemIndicator />
            </ListBox.Item>
            <ListBox.Item id="1440p" textValue="1440p">
              1440p
              <ListBox.ItemIndicator />
            </ListBox.Item>
          </ListBox>
        </Select.Popover>
      </Select>

      <Select
        isDisabled={disabled}
        value={String(fps)}
        className="text-xs"
        onChange={(key) => {
          const value = Number(key);
          if (value === 30 || value === 60) {
            onFpsChange(value);
          }
        }}>
        <Label>{t("friends.cloudStreams.fps")}</Label>
        <Select.Trigger>
          <Select.Value />
          <Select.Indicator />
        </Select.Trigger>
        <Select.Popover>
          <ListBox>
            <ListBox.Item id="30" textValue="30 FPS">
              30 FPS
              <ListBox.ItemIndicator />
            </ListBox.Item>
            <ListBox.Item id="60" textValue="60 FPS">
              60 FPS
              <ListBox.ItemIndicator />
            </ListBox.Item>
          </ListBox>
        </Select.Popover>
      </Select>
    </div>
  );
}
