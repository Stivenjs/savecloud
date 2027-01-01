import { Button, Card, ListBox, Modal, Select, Spinner } from "@heroui/react";
import { Archive, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { cleanupOldBackups, setKeepBackupsPerGame, deleteAllLocalBackups } from "@services/tauri/config.service";
import { toastError, toastSuccess } from "@utils/toast";
import { useConfig } from "@hooks/useConfig";

const KEEP_OPTIONS = [0, 3, 5, 10, 20] as const;
const DEFAULT_KEEP = 10;

export function LocalBackupInfoCard() {
  const { t } = useTranslation();
  const { config, refetch } = useConfig();
  const [keepLastN, setKeepLastN] = useState(DEFAULT_KEEP);
  const [cleaning, setCleaning] = useState(false);
  const [isDeleteAllModalOpen, setIsDeleteAllModalOpen] = useState(false);

  useEffect(() => {
    const n = config?.keepBackupsPerGame ?? DEFAULT_KEEP;
    setKeepLastN(KEEP_OPTIONS.includes(n as (typeof KEEP_OPTIONS)[number]) ? n : DEFAULT_KEEP);
  }, [config?.keepBackupsPerGame]);

  const handleCleanup = async () => {
    setCleaning(true);
    try {
      const result = await cleanupOldBackups(keepLastN);
      if (result.backupsDeleted > 0) {
        toastSuccess(
          t("settings.localBackup.toastSpaceFreed"),
          t(
            keepLastN === 0
              ? "settings.localBackup.toastSpaceFreedDescZero"
              : "settings.localBackup.toastSpaceFreedDesc",
            {
              count: result.backupsDeleted,
              games: result.gamesAffected,
              keep: keepLastN,
            }
          )
        );
      } else {
        toastSuccess(
          t("settings.localBackup.toastNoChanges"),
          t(
            keepLastN === 0 ? "settings.localBackup.toastNoChangesDescZero" : "settings.localBackup.toastNoChangesDesc",
            { keep: keepLastN }
          )
        );
      }
    } catch (e) {
      toastError(t("settings.localBackup.toastCleanupError"), e instanceof Error ? e.message : String(e));
    } finally {
      setCleaning(false);
    }
  };

  const handleDeleteAllBackups = async () => {
    setCleaning(true);
    try {
      await deleteAllLocalBackups();
      toastSuccess(t("settings.localBackup.toastDeletedAll"), t("settings.localBackup.toastDeletedAllDesc"));
      setIsDeleteAllModalOpen(false);
    } catch (e) {
      toastError(t("settings.localBackup.toastDeleteError"), e instanceof Error ? e.message : String(e));
    } finally {
      setCleaning(false);
    }
  };

  return (
    <Card className="bg-default-50">
      <Card.Content className="gap-4">
        <div className="flex items-center gap-2">
          <Archive size={20} className="text-default-500" />
          <h2 className="text-base font-semibold text-foreground">{t("settings.localBackup.title")}</h2>
        </div>

        <p className="text-sm text-default-600">
          {t("settings.localBackup.desc")}{" "}
          <code className="rounded bg-default-200 px-1 font-mono text-xs">SaveCloud/backups/[juego]/[fecha]</code>
        </p>

        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-sm text-default-600">
            {t("settings.localBackup.keepLast")}
            <Select
              value={String(keepLastN)}
              onChange={async (selectedKey) => {
                if (selectedKey === undefined || selectedKey === null) return;
                const value = Number(selectedKey);
                if (!KEEP_OPTIONS.includes(value as (typeof KEEP_OPTIONS)[number])) return;
                const previousValue = keepLastN;
                setKeepLastN(value);
                try {
                  await setKeepBackupsPerGame(value);
                  await refetch();
                } catch (e) {
                  setKeepLastN(previousValue);
                  toastError(t("settings.localBackup.toastSaveError"), e instanceof Error ? e.message : String(e));
                }
              }}
              className="min-w-22.5">
              <Select.Trigger>
                <Select.Value />
                <Select.Indicator />
              </Select.Trigger>
              <Select.Popover>
                <ListBox>
                  {KEEP_OPTIONS.map((n) => (
                    <ListBox.Item key={String(n)} id={String(n)} textValue={String(n)}>
                      {n}
                      <ListBox.ItemIndicator />
                    </ListBox.Item>
                  ))}
                </ListBox>
              </Select.Popover>
            </Select>
            {t("settings.localBackup.backupsPerGame")}
          </label>

          <Button size="sm" variant="secondary" onPress={handleCleanup} isPending={cleaning}>
            {cleaning ? <Spinner size="sm" color="current" /> : <Trash2 size={16} />}
            {t("settings.localBackup.freeSpaceNow")}
          </Button>

          <Button size="sm" variant="danger-soft" onPress={() => setIsDeleteAllModalOpen(true)}>
            {t("settings.localBackup.deleteAll")}
          </Button>
        </div>

        {keepLastN === 0 && <p className="text-sm text-warning">{t("settings.localBackup.disabledDesc")}</p>}

        <Modal.Backdrop
          isOpen={isDeleteAllModalOpen}
          onOpenChange={(open) => setIsDeleteAllModalOpen(open)}
          variant="blur"
          isDismissable={!cleaning}
          isKeyboardDismissDisabled={cleaning}>
          <Modal.Container placement="center" size="md">
            <Modal.Dialog>
              <Modal.CloseTrigger />
              <Modal.Header>
                <Modal.Heading className="text-danger">{t("settings.localBackup.deleteAllTitle")}</Modal.Heading>
              </Modal.Header>
              <Modal.Body>
                <p className="text-sm text-default-700">
                  <span className="font-medium">{t("settings.localBackup.deleteAllWarning")}</span>
                </p>
              </Modal.Body>
              <Modal.Footer>
                <Button variant="ghost" onPress={() => setIsDeleteAllModalOpen(false)} isDisabled={cleaning}>
                  {t("common.cancel")}
                </Button>
                <Button variant="danger" isPending={cleaning} onPress={handleDeleteAllBackups}>
                  {cleaning && <Spinner size="sm" color="current" />}
                  {t("settings.localBackup.confirmDelete")}
                </Button>
              </Modal.Footer>
            </Modal.Dialog>
          </Modal.Container>
        </Modal.Backdrop>
      </Card.Content>
    </Card>
  );
}
