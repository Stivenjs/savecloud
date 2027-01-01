import { useCallback, useState } from "react";
import { Button, Description, FieldError, Input, InputGroup, Label, TextField } from "@heroui/react";
import { open } from "@tauri-apps/plugin-dialog";
import { FolderOpen, CheckCircle2, AlertTriangle, Loader2, Plus, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { GameFormState } from "@/hooks/useGameForm";
import { usePathValidation } from "@/hooks/usePathValidation";
import { formatBytes } from "@/utils/format";
import { dedupePreserveGamePaths } from "@utils/gameSavePaths";
import { getUnknownErrorMessage } from "@utils/errorMessage";

interface GeneralTabProps {
  form: GameFormState;
  setField: <K extends keyof GameFormState>(key: K, value: GameFormState[K]) => void;
  setError: (error: string | null) => void;
  error: string | null;
  mode: "add" | "edit";
}

function SavePathRow({
  pathValue,
  onChange,
  onRemove,
}: {
  pathValue: string;
  onChange: (v: string) => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const { isValidating, result } = usePathValidation(pathValue);

  const status = (() => {
    if (!pathValue.trim())
      return <span className="text-[11px] text-default-400">{t("library.gameDrawerGeneral.emptyPathHint")}</span>;
    if (isValidating)
      return (
        <span className="flex items-center gap-1 text-[11px] text-default-500">
          <Loader2 size={12} className="animate-spin" /> {t("library.gameDrawerGeneral.verifying")}
        </span>
      );
    if (result) {
      if (result.exists) {
        const sizeInfo = result.sizeBytes ? ` · ${formatBytes(result.sizeBytes)}` : "";
        return (
          <span className="flex items-center gap-1 text-[11px] text-success">
            <CheckCircle2 size={12} /> {t("library.gameDrawerGeneral.pathFound", { sizeInfo })}
          </span>
        );
      }
      return (
        <span className="flex items-center gap-1 text-[11px] text-danger">
          <AlertTriangle size={12} /> {t("library.gameDrawerGeneral.pathNotFoundOnDevice")}
        </span>
      );
    }
    return null;
  })();

  return (
    <div className="flex flex-col gap-2 rounded-lg border border-default-200 bg-default-50/40 px-3 py-2.5 dark:border-default-100/15 dark:bg-default-100/10">
      <div className="flex gap-2">
        <TextField
          className="flex-1 min-w-0"
          aria-label={t("library.gameDrawerGeneral.savePathAria")}
          value={pathValue}
          onChange={onChange}
          isInvalid={result?.exists === false && pathValue.trim() !== "" && !isValidating}>
          <Input placeholder={t("library.gameDrawerGeneral.pathPlaceholder")} variant="secondary" />
        </TextField>
        <Button
          isIconOnly
          size="sm"
          variant="ghost"
          className="shrink-0 text-danger"
          aria-label={t("library.gameDrawerGeneral.removePath")}
          onPress={onRemove}>
          <Trash2 size={16} />
        </Button>
      </div>
      {status && <div className="text-default-600">{status}</div>}
    </div>
  );
}

export function GameDrawerGeneralTab({ form, setField, setError, error, mode }: GeneralTabProps) {
  const { t } = useTranslation();
  const [manualDraft, setManualDraft] = useState("");

  const mergePathsFromPicker = useCallback(
    (picked: readonly string[]) => {
      setError(null);
      setField("paths", dedupePreserveGamePaths([...form.paths, ...picked]));
    },
    [form.paths, setField, setError]
  );

  const handleBrowseFolders = async () => {
    setError(null);
    try {
      const selected = await open({
        directory: true,
        multiple: true,
        title: t("library.gameDrawerGeneral.pickFoldersTitle"),
      });
      const list =
        selected == null ? [] : Array.isArray(selected) ? selected : typeof selected === "string" ? [selected] : [];
      mergePathsFromPicker(list);
    } catch (e) {
      setError(getUnknownErrorMessage(e));
    }
  };

  const appendManualDraft = () => {
    const trimmed = manualDraft.trim();
    setError(null);
    if (!trimmed) return;
    mergePathsFromPicker([trimmed]);
    setManualDraft("");
  };

  return (
    <div className="flex flex-col gap-4">
      <TextField value={form.gameId} onChange={(v) => setField("gameId", v)} autoFocus>
        <Label>{t("library.gameDrawerGeneral.gameNameLabel")}</Label>
        <Input placeholder={t("library.gameDrawerGeneral.gameNamePlaceholder")} variant="secondary" />
        <Description>
          {mode === "add"
            ? t("library.gameDrawerGeneral.gameNameDescAdd")
            : t("library.gameDrawerGeneral.gameNameDescEdit")}
        </Description>
      </TextField>

      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div className="min-w-0">
            <p className="text-sm font-medium text-foreground">{t("library.gameDrawerGeneral.savePathsTitle")}</p>
            <p className="mt-1 text-[11px] leading-relaxed text-default-400">
              {t("library.gameDrawerGeneral.savePathsDescLong")}
            </p>
          </div>
          <Button size="sm" variant="secondary" onPress={() => void handleBrowseFolders()}>
            <FolderOpen size={16} />
            {t("library.gameDrawerGeneral.addFolders")}
          </Button>
        </div>

        {form.paths.length === 0 ? (
          <p className="rounded-lg border border-dashed border-default-300 px-3 py-3 text-xs text-default-500 dark:border-default-100/25">
            {t("library.gameDrawerGeneral.noPathsYetLong")}
          </p>
        ) : (
          <div className="flex flex-col gap-2">
            {form.paths.map((p, i) => (
              <SavePathRow
                key={`${p}:${i}`}
                pathValue={p}
                onChange={(v) => {
                  const next = [...form.paths];
                  next[i] = v;
                  setField("paths", next);
                }}
                onRemove={() => {
                  setField(
                    "paths",
                    form.paths.filter((_, idx) => idx !== i)
                  );
                }}
              />
            ))}
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          <TextField className="min-w-48 flex-1" value={manualDraft} onChange={setManualDraft} isInvalid={!!error}>
            <Label>{t("library.gameDrawerGeneral.manualPathLabel")}</Label>
            <InputGroup variant="secondary">
              <InputGroup.Input placeholder={t("library.gameDrawerGeneral.manualPathPlaceholder")} />
              <InputGroup.Suffix>
                <Button
                  size="sm"
                  isIconOnly
                  variant="ghost"
                  aria-label={t("library.gameDrawerGeneral.addWrittenPath")}
                  onPress={appendManualDraft}>
                  <Plus size={18} />
                </Button>
              </InputGroup.Suffix>
            </InputGroup>
            {error && <FieldError>{error}</FieldError>}
          </TextField>
        </div>
      </div>

      <TextField value={form.editionLabel} onChange={(v) => setField("editionLabel", v)}>
        <Label>{t("library.gameDrawerGeneral.editionLabel")}</Label>
        <Input placeholder={t("library.gameDrawerGeneral.editionPlaceholder")} variant="secondary" />
        <Description>{t("library.gameDrawerGeneral.editionDesc")}</Description>
      </TextField>

      <TextField value={form.sourceUrl} onChange={(v) => setField("sourceUrl", v)} type="url">
        <Label>{t("library.gameDrawerGeneral.sourceUrlLabel")}</Label>
        <Input placeholder={t("library.gameDrawerGeneral.sourceUrlPlaceholder")} variant="secondary" />
      </TextField>
    </div>
  );
}
