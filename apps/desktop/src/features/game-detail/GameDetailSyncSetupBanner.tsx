import { Button, Card } from "@heroui/react";
import { CloudOff, Settings } from "lucide-react";
import { openOrFocusSettingsWindow } from "@/windows/settingsWindow";

/** Aviso en detalle de juego cuando no hay cuenta/API de nube (misma idea que en la lista: acciones de nube no disponibles). */
export function GameDetailSyncSetupBanner() {
  return (
    <Card className="border border-primary-200/50 bg-primary-50/30 dark:border-primary-500/20 dark:bg-primary-500/5">
      <Card.Content className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex gap-3">
          <CloudOff className="mt-0.5 shrink-0 text-primary" size={22} aria-hidden />
          <div>
            <p className="text-sm font-semibold text-foreground">Sincronización con la nube no configurada</p>
            <p className="mt-1 text-sm text-default-600">
              En <strong className="text-foreground">Configuración</strong> puedes enlazar la API y el almacenamiento.
              Hasta entonces no podrás subir, descargar ni compartir guardados; el resto de acciones del juego sigue
              disponible.
            </p>
          </div>
        </div>
        <Button
          variant="secondary"
          className="shrink-0 self-start sm:self-auto"
          onPress={() => {
            void openOrFocusSettingsWindow();
          }}>
          <Settings size={18} />
          Ir a configuración
        </Button>
      </Card.Content>
    </Card>
  );
}
