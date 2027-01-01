//! Comandos de jobs de descarga desde fuentes.

use tauri::{AppHandle, Emitter, Manager};

use super::super::domain::{DownloadProtocol, SourceDownloadJob, SourceJobStatus};
use super::super::events;
use super::super::queue::{cancel_job, new_job_id, now_iso, spawn_job, SourcesState};
use super::super::store;

/// Lista jobs de descarga activos o recientes.
#[tauri::command]
pub async fn list_source_download_jobs(
    state: tauri::State<'_, SourcesState>,
) -> Result<Vec<SourceDownloadJob>, String> {
    Ok(state.list_jobs())
}

/// Encola una descarga desde un item de catálogo.
#[tauri::command]
pub async fn start_source_download(
    source_id: String,
    item_id: String,
    destination_dir: String,
    preferred_protocol: Option<DownloadProtocol>,
    selected_uri: Option<String>,
    app: AppHandle,
    state: tauri::State<'_, SourcesState>,
) -> Result<String, String> {
    let sources = store::load_sources()?;
    let source = sources
        .iter()
        .find(|s| s.id == source_id)
        .ok_or_else(|| format!("Fuente no encontrada: {source_id}"))?;
    let item = source
        .downloads
        .iter()
        .find(|s| s.id == item_id)
        .ok_or_else(|| format!("Item no encontrado: {item_id}"))?;

    let selected = if let Some(ref explicit_uri) = selected_uri {
        item.uris
            .iter()
            .find(|u| u.uri == *explicit_uri)
            .cloned()
            .or_else(|| item.uris.first().cloned())
    } else if let Some(pref) = preferred_protocol {
        item.uris
            .iter()
            .find(|u| u.protocol == pref)
            .cloned()
            .or_else(|| item.uris.first().cloned())
    } else {
        item.uris
            .iter()
            .find(|u| {
                matches!(
                    u.protocol,
                    DownloadProtocol::TorrentMagnet | DownloadProtocol::TorrentFile
                )
            })
            .cloned()
            .or_else(|| {
                item.uris
                    .iter()
                    .find(|u| u.protocol == DownloadProtocol::Http)
                    .cloned()
            })
            .or_else(|| item.uris.first().cloned())
    }
    .ok_or_else(|| "No hay URIs válidas para descargar".to_string())?;

    // Evitar duplicar descargas si ya existe un job activo para la misma URI o el mismo item/destino.
    if let Some(existing) = state.list_jobs().into_iter().find(|j| {
        matches!(
            j.status,
            SourceJobStatus::Queued
                | SourceJobStatus::Running
                | SourceJobStatus::Paused
                | SourceJobStatus::Extracting
        ) && (j.selected_uri == selected.uri
            || (j.source_id == source_id
                && j.item_id == item_id
                && j.destination_dir == destination_dir))
    }) {
        log::info!(
            "[Sources] Reutilizando job activo existente {} para {} ({})",
            existing.job_id,
            existing.title,
            existing.selected_uri
        );
        events::emit_progress(&app, &existing);
        return Ok(existing.job_id);
    }

    let job_id = new_job_id();
    let now = now_iso();
    let job = SourceDownloadJob {
        job_id: job_id.clone(),
        source_id: source_id.clone(),
        item_id: item_id.clone(),
        title: item.title.clone(),
        destination_dir,
        selected_uri: selected.uri,
        protocol: selected.protocol,
        status: SourceJobStatus::Queued,
        loaded: 0,
        total: 0,
        download_speed_bytes: 0,
        eta_seconds: None,
        error: None,
        external_id: None,
        output_file_name: None,
        status_detail: None,
        created_at: now.clone(),
        updated_at: now,
    };

    state.upsert_job(job.clone())?;
    events::emit_progress(&app, &job);
    spawn_job(app, job_id.clone());
    Ok(job_id)
}

/// Encola descarga peer LAN (mismo panel de progreso que fuentes HTTP).
pub async fn start_peer_game_download_inner(
    app: AppHandle,
    game_key: String,
    title: String,
    destination_dir: String,
    target_user_id: String,
    target_device_id: String,
    manifest_hash: String,
) -> Result<String, String> {
    let state = app.state::<SourcesState>();
    let job_id = new_job_id();
    let now = now_iso();
    let peer_uri = serde_json::json!({
        "gameKey": game_key,
        "targetUserId": target_user_id,
        "targetDeviceId": target_device_id,
        "manifestHash": manifest_hash,
    })
    .to_string();

    let job = SourceDownloadJob {
        job_id: job_id.clone(),
        source_id: "peer-lan".to_string(),
        item_id: game_key.clone(),
        title,
        destination_dir,
        selected_uri: peer_uri,
        protocol: DownloadProtocol::PeerLan,
        status: SourceJobStatus::Queued,
        loaded: 0,
        total: 0,
        download_speed_bytes: 0,
        eta_seconds: None,
        error: None,
        external_id: Some(target_device_id),
        output_file_name: None,
        status_detail: None,
        created_at: now.clone(),
        updated_at: now,
    };

    state.upsert_job(job.clone())?;
    events::emit_progress(&app, &job);
    spawn_job(app, job_id.clone());
    Ok(job_id)
}

/// Cancela un job de descarga en curso.
#[tauri::command]
pub async fn cancel_source_download(
    job_id: String,
    state: tauri::State<'_, SourcesState>,
    app: AppHandle,
) -> Result<(), String> {
    let mut job = state
        .list_jobs()
        .into_iter()
        .find(|j| j.job_id == job_id)
        .ok_or_else(|| "Job no encontrado".to_string())?;

    if matches!(
        job.status,
        SourceJobStatus::Completed | SourceJobStatus::Cancelled | SourceJobStatus::Failed
    ) {
        return Ok(());
    }

    match job.protocol {
        DownloadProtocol::TorrentMagnet | DownloadProtocol::TorrentFile => {
            if let Some(info_hash) = job.external_id.clone() {
                let torrent_state = app.state::<crate::torrent::state::TorrentState>();
                let session = {
                    let mut engine = torrent_state.engine.lock().await;
                    engine.unregister_active(&info_hash);
                    engine.session()
                };

                let info_hash_clone = info_hash.clone();
                tauri::async_runtime::spawn(async move {
                    let _ = crate::torrent::engine::cancel_via_session(&session, &info_hash_clone)
                        .await;
                });

                let _ = app.emit(crate::torrent::engine::TORRENT_CANCELLED_EVENT, &info_hash);
            }
        }
        DownloadProtocol::Http => {
            cancel_job(&state, &job_id);
            if let Some(ref name) = job.output_file_name {
                let dest = std::path::PathBuf::from(&job.destination_dir);
                let path = dest.join(name);
                let part_path = dest.join(format!("{name}.part"));
                let meta_path = dest.join(format!("{name}.part.meta"));
                let _ = tokio::fs::remove_file(path).await;
                let _ = tokio::fs::remove_file(part_path).await;
                let _ = tokio::fs::remove_file(meta_path).await;
            }
        }
        DownloadProtocol::PeerLan => {
            cancel_job(&state, &job_id);
        }
        _ => {}
    }

    job.status = SourceJobStatus::Cancelled;
    job.updated_at = now_iso();
    job.error = None;
    state.upsert_job(job.clone())?;
    events::emit_progress(&app, &job);
    events::emit_terminal(&app, &job);
    cancel_job(&state, &job_id);
    state.remove_job(&job_id)?;
    Ok(())
}

/// Pausa un job de descarga.
#[tauri::command]
pub async fn pause_source_download(job_id: String, app: AppHandle) -> Result<(), String> {
    let sources = app.state::<SourcesState>();
    let mut job = sources
        .list_jobs()
        .into_iter()
        .find(|j| j.job_id == job_id)
        .ok_or_else(|| "Job no encontrado".to_string())?;

    if job.status != SourceJobStatus::Running && job.status != SourceJobStatus::Queued {
        return Err("La descarga no está en curso".to_string());
    }

    match job.protocol {
        DownloadProtocol::TorrentMagnet | DownloadProtocol::TorrentFile => {
            if let Some(info_hash) = job.external_id.clone() {
                let torrent_state = app.state::<crate::torrent::state::TorrentState>();
                let session = {
                    let engine = torrent_state.engine.lock().await;
                    engine.session()
                };

                let info_hash_clone = info_hash.clone();
                tauri::async_runtime::spawn(async move {
                    let _ =
                        crate::torrent::engine::pause_via_session(&session, &info_hash_clone).await;
                });
            }
        }
        DownloadProtocol::PeerLan | DownloadProtocol::Http => {
            sources.request_pause(&job_id);
        }
        _ => {}
    }

    job.status = SourceJobStatus::Paused;
    job.updated_at = now_iso();
    sources.upsert_job(job.clone())?;
    events::emit_progress(&app, &job);
    Ok(())
}

/// Reanuda un job de descarga pausado.
#[tauri::command]
pub async fn resume_source_download(job_id: String, app: AppHandle) -> Result<(), String> {
    let sources = app.state::<SourcesState>();
    let mut job = sources
        .list_jobs()
        .into_iter()
        .find(|j| j.job_id == job_id)
        .ok_or_else(|| "Job no encontrado".to_string())?;

    if job.status != SourceJobStatus::Paused {
        return Err("La descarga no está en pausa".to_string());
    }

    job.status = SourceJobStatus::Queued;
    job.updated_at = now_iso();
    sources.upsert_job(job.clone())?;

    if job.protocol == DownloadProtocol::PeerLan || job.protocol == DownloadProtocol::Http {
        sources.reset_pause_flag(&job_id);
        spawn_job(app, job_id);
        return Ok(());
    }

    let is_torrent = matches!(
        job.protocol,
        DownloadProtocol::TorrentMagnet | DownloadProtocol::TorrentFile
    );
    let mut resumed_via_session = false;

    if is_torrent {
        if let Some(info_hash) = &job.external_id {
            let torrent_state = app.state::<crate::torrent::state::TorrentState>();
            let session = {
                let engine = torrent_state.engine.lock().await;
                engine.session()
            };
            if crate::torrent::engine::resume_via_session(&session, info_hash)
                .await
                .is_ok()
            {
                resumed_via_session = true;
                job.status = SourceJobStatus::Running;
                job.updated_at = now_iso();
                sources.upsert_job(job.clone())?;
                events::emit_progress(&app, &job);
            }
        }
    }

    if !resumed_via_session {
        spawn_job(app, job_id);
    }

    Ok(())
}
