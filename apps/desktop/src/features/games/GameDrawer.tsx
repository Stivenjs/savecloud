import { Button, Drawer, Spinner, Tabs } from "@heroui/react";
import { Gamepad2, Image, Play } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { ConfiguredGame } from "@app-types/config";
import { toGameId } from "@utils/gameImage";
import { dedupePreserveGamePaths } from "@utils/gameSavePaths";
import { getUnknownErrorMessage } from "@utils/errorMessage";
import {
  addGame,
  renameGame,
  renameGameInCloud,
  scheduleConfigBackupToCloud,
  setGameExecutableNames,
  setGameLaunchExecutable,
  updateGame,
} from "@services/tauri";
import { STABLE_EMPTY_GAME_PATHS, useGameForm } from "@/hooks/useGameForm";
import { GameDrawerGeneralTab } from "@/features/games/GameDrawerGeneralTab";
import { GameDrawerLaunchTab } from "@/features/games/GameDrawerLaunchTab";
import { GameDrawerMediaTab } from "@/features/games/GameDrawerMediaTab";

interface GameDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  mode: "add" | "edit";
  game?: ConfiguredGame | null;
  initialPaths?: string[];
  suggestedId?: string;
}

export function GameDrawer({
  isOpen,
  onClose,
  onSuccess,
  mode,
  game = null,
  initialPaths = STABLE_EMPTY_GAME_PATHS,
  suggestedId = "",
}: GameDrawerProps) {
  const { t } = useTranslation();
  const { form, setField, resetForm, error, setError, loading, setLoading, isDirty } = useGameForm({
    isOpen,
    mode,
    game,
    initialPaths,
    suggestedId,
  });

  const handleClose = () => {
    resetForm();
    onClose();
  };

  const handleSubmit = async () => {
    const rawName = form.gameId.trim();
    const paths = dedupePreserveGamePaths(form.paths);

    if (!rawName) {
      setError(t("library.gameDrawer.nameRequired"));
      return;
    }

    const finalId = toGameId(rawName);

    setLoading(true);
    setError(null);

    try {
      if (mode === "add") {
        await addGame(
          finalId,
          paths,
          form.editionLabel.trim() || undefined,
          form.sourceUrl.trim() || undefined,
          form.selectedSteamAppId || undefined,
          form.imageUrl.trim() || undefined
        );
      } else if (game) {
        const idChanged = finalId !== game.id;
        if (idChanged) {
          await renameGameInCloud(game.id, finalId);
          await renameGame(game.id, finalId);
        }

        await updateGame(
          idChanged ? finalId : game.id,
          paths,
          form.editionLabel.trim() || undefined,
          form.sourceUrl.trim() || undefined,
          form.selectedSteamAppId ?? undefined,
          form.imageUrl.trim() || undefined
        );
      }

      await Promise.all([
        setGameLaunchExecutable(finalId, form.launchExecutablePath.trim() || null),
        setGameExecutableNames(finalId, form.executableNames),
      ]);
      scheduleConfigBackupToCloud();

      onSuccess();
      handleClose();
    } catch (e) {
      setError(getUnknownErrorMessage(e));
    } finally {
      setLoading(false);
    }
  };

  const title = mode === "add" ? t("library.gameDrawer.addTitle") : t("library.gameDrawer.editTitle");
  const submitLabel = mode === "add" ? t("library.gameDrawer.addButton") : t("library.gameDrawer.saveChanges");
  const canSubmit = !!form.gameId.trim() && isDirty;

  return (
    <Drawer.Backdrop isOpen={isOpen} onOpenChange={(open) => !open && handleClose()} variant="blur">
      <Drawer.Content placement="right">
        <Drawer.Dialog className="w-full max-w-[30rem] overflow-x-hidden">
          <Drawer.CloseTrigger />
          <Drawer.Header className="flex flex-col gap-1 pr-10">
            <Drawer.Heading className="text-lg font-semibold">{title}</Drawer.Heading>
            {mode === "edit" && game && (
              <p className="text-xs text-default-400 truncate">
                {t("library.gameDrawer.editing", { gameId: game.id })}
              </p>
            )}
          </Drawer.Header>

          <Drawer.Body className="overflow-x-hidden px-4">
            <Tabs className="w-full">
              <Tabs.ListContainer className="w-full">
                <Tabs.List aria-label={t("library.gameDrawer.tabsAriaLabel")} className="grid w-full grid-cols-3">
                  <Tabs.Tab id="general" className="min-w-0 justify-center px-2">
                    <div className="flex min-w-0 items-center justify-center gap-1.5">
                      <Gamepad2 size={14} className="shrink-0" />
                      <span className="truncate">{t("library.gameDrawer.tabGeneral")}</span>
                    </div>
                    <Tabs.Indicator />
                  </Tabs.Tab>

                  <Tabs.Tab id="media" className="min-w-0 justify-center px-2">
                    <div className="flex min-w-0 items-center justify-center gap-1.5">
                      <Image size={14} className="shrink-0" />
                      <span className="truncate">{t("library.gameDrawer.tabMedia")}</span>
                    </div>
                    <Tabs.Indicator />
                  </Tabs.Tab>

                  <Tabs.Tab id="launch" className="min-w-0 justify-center px-2">
                    <div className="flex min-w-0 items-center justify-center gap-1.5">
                      <Play size={14} className="shrink-0" />
                      <span className="truncate">{t("library.gameDrawer.tabLaunch")}</span>
                    </div>
                    <Tabs.Indicator />
                  </Tabs.Tab>
                </Tabs.List>
              </Tabs.ListContainer>

              <Tabs.Panel id="general" className="pt-4">
                <GameDrawerGeneralTab form={form} setField={setField} setError={setError} error={error} mode={mode} />
              </Tabs.Panel>

              <Tabs.Panel id="media" className="pt-4">
                <GameDrawerMediaTab form={form} setField={setField} setError={setError} isOpen={isOpen} />
              </Tabs.Panel>

              <Tabs.Panel id="launch" className="pt-4">
                <GameDrawerLaunchTab form={form} setField={setField} setError={setError} isOpen={isOpen} />
              </Tabs.Panel>
            </Tabs>

            {error && (
              <div className="mt-3 rounded-lg border border-danger/30 bg-danger/5 px-3 py-2">
                <p className="text-xs text-danger">{error}</p>
              </div>
            )}
          </Drawer.Body>

          <Drawer.Footer>
            <Button variant="tertiary" onPress={handleClose}>
              {t("common.cancel")}
            </Button>
            <Button variant="primary" onPress={handleSubmit} isPending={loading} isDisabled={!canSubmit}>
              {loading && <Spinner size="sm" color="current" />}
              {submitLabel}
            </Button>
          </Drawer.Footer>
        </Drawer.Dialog>
      </Drawer.Content>
    </Drawer.Backdrop>
  );
}
