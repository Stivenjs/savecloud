//! Motor de descarga acelerada multi-segmento en paralelo.
//!
//! Divide el archivo en 2 o 4 conexiones concurrentes con rangos HTTP (`Range: bytes=X-Y`),
//! sincronizando la escritura atómica directa a disco sin locks y persistiendo metadatos
//! en `.part.meta` para soportar pausa y reanudación exacta sin pérdidas.

use std::path::Path;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};

use futures_util::StreamExt;
use serde::{Deserialize, Serialize};

use super::io::{allocate_file_fast, write_at, write_json_atomically};
use super::retry::{retry_delay, wait_for_retry};
use super::validation::{response_is_html_or_json, validate_partial_response};
use crate::network::{apply_profile, DownloadProfile};

/// Número de conexiones concurrentes en descargas multi-segmento.
pub const NUM_PARALLEL_SEGMENTS: usize = 4;

/// Respuestas `200 OK` a rangos solicitan un reinicio en modo secuencial.
pub const RANGE_UNSUPPORTED_ERROR: &str = "range_unsupported:";

/// Un `429` repetido reduce la descarga a un único stream.
pub const PARALLELISM_REDUCE_ERROR: &str = "parallelism_reduce:";

/// Bytes descargados entre emisiones de progreso (evita saturar IPC/UI).
pub const HTTP_PROGRESS_EMIT_BYTES: u64 = 512 * 1024;

/// Intervalo mínimo entre emisiones de progreso.
pub const HTTP_PROGRESS_EMIT_INTERVAL: Duration = Duration::from_millis(500);

/// Intervalo de persistencia en disco del archivo `.part.meta`.
const META_SAVE_INTERVAL: Duration = Duration::from_secs(2);

/// Estado de progreso de un segmento individual dentro del archivo completo.
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct DownloadSegment {
    pub index: usize,
    pub start: u64,
    pub current: u64,
    pub end: u64,
}

/// Metadata serializada en `{nombre}.part.meta` para reanudar la descarga.
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct DownloadMeta {
    pub total: u64,
    pub segments: Vec<DownloadSegment>,
    /// Entity validator captured from the initial response, if the hoster provides one.
    #[serde(default)]
    pub validator: Option<String>,
}

/// Genera la partición inicial equilibrada en 4 rangos de bytes para un archivo de tamaño `total`.
pub fn create_default_segments(total: u64) -> Vec<DownloadSegment> {
    create_segments(total, NUM_PARALLEL_SEGMENTS)
}

fn create_segments(total: u64, count: usize) -> Vec<DownloadSegment> {
    let seg_size = total / count as u64;
    let mut segments = Vec::with_capacity(count);

    for i in 0..count {
        let start = i as u64 * seg_size;
        let end = if i == count - 1 {
            total.saturating_sub(1)
        } else {
            ((i as u64 + 1) * seg_size).saturating_sub(1)
        };
        segments.push(DownloadSegment {
            index: i,
            start,
            current: start,
            end,
        });
    }

    segments
}

fn segment_count_for_size(total: u64) -> usize {
    const FOUR_SEGMENT_THRESHOLD: u64 = 128 * 1024 * 1024;
    if total < FOUR_SEGMENT_THRESHOLD {
        2
    } else {
        NUM_PARALLEL_SEGMENTS
    }
}

/// Descarga rangos en paralelo, usando 2 conexiones para archivos menores de 128 MiB
/// y hasta 4 para archivos mayores.
pub async fn run_multi_segment_download<F>(
    client: &reqwest::Client,
    effective_uri: &str,
    profile: &DownloadProfile,
    part_path: &Path,
    meta_path: &Path,
    total: u64,
    validator: Option<String>,
    cancel_flag: Arc<AtomicBool>,
    pause_flag: Arc<AtomicBool>,
    mut emit_progress: F,
) -> Result<u64, String>
where
    F: FnMut(u64, u64, bool) -> Result<(), String>,
{
    let segment_count = segment_count_for_size(total);
    let saved_segments = if meta_path.exists() {
        match tokio::fs::read(meta_path).await {
            Ok(bytes) => serde_json::from_slice::<DownloadMeta>(&bytes)
                .ok()
                .filter(|meta| {
                    meta.total == total
                        && meta.validator == validator
                        && segments_are_valid(&meta.segments, total, segment_count)
                        && std::fs::metadata(part_path).is_ok_and(|file| file.len() == total)
                })
                .map(|meta| meta.segments),
            Err(_) => None,
        }
    } else {
        None
    };
    let segments = saved_segments.unwrap_or_else(|| {
        if segment_count == NUM_PARALLEL_SEGMENTS {
            create_default_segments(total)
        } else {
            create_segments(total, segment_count)
        }
    });

    let std_file = std::fs::OpenOptions::new()
        .create(true)
        .truncate(false)
        .read(true)
        .write(true)
        .open(part_path)
        .map_err(|e| format!("No se pudo abrir archivo de descarga: {e}"))?;

    // Asignación ultra-rápida (instantánea vía sparse file en NTFS) sin congelar la app
    let _ = allocate_file_fast(&std_file, total);
    let file_arc = Arc::new(std_file);

    let initial_loaded: u64 = segments
        .iter()
        .map(|s| s.current.saturating_sub(s.start))
        .sum();
    let loaded_atomic = Arc::new(AtomicU64::new(initial_loaded));
    let segments_state = Arc::new(tokio::sync::Mutex::new(segments));

    let mut tasks = tokio::task::JoinSet::new();

    for seg_idx in 0..segment_count {
        let seg = {
            let guard = segments_state.lock().await;
            guard[seg_idx].clone()
        };

        if seg.current > seg.end {
            continue;
        }

        let client = client.clone();
        let uri = effective_uri.to_string();
        let profile = profile.clone();
        let file_arc = Arc::clone(&file_arc);
        let loaded_atomic = Arc::clone(&loaded_atomic);
        let segments_state = Arc::clone(&segments_state);
        let cancel_flag = Arc::clone(&cancel_flag);
        let pause_flag = Arc::clone(&pause_flag);
        let validator = validator.clone();

        tasks.spawn(async move {
            let mut curr = seg.current;
            let end = seg.end;
            let mut retries = 0usize;
            const MAX_RETRIES: usize = 6;

            while curr <= end {
                if cancel_flag.load(Ordering::Relaxed) || pause_flag.load(Ordering::Relaxed) {
                    break;
                }

                let range = format!("bytes={curr}-{end}");
                let req = client
                    .get(&uri)
                    .header("Range", range)
                    .header("Accept-Encoding", "identity");
                let req = if let Some(value) = validator.as_deref() {
                    req.header(reqwest::header::IF_RANGE, value)
                } else {
                    req
                };
                let req = apply_profile(req, &profile);

                let res = match req.send().await {
                    Ok(r) => r,
                    Err(e) => {
                        retries += 1;
                        if retries > MAX_RETRIES {
                            return Err(format!("Error conectando segmento {seg_idx} tras {retries} intentos: {e}"));
                        }
                        let backoff = retry_delay(retries, None);
                        log::warn!(
                            "Segmento {seg_idx} fallo de conexión ({e}), reintentando {retries}/{MAX_RETRIES} en {backoff:?}..."
                        );
                        wait_for_retry(backoff, &cancel_flag, &pause_flag).await?;
                        continue;
                    }
                };

                let status = res.status();
                if status == reqwest::StatusCode::OK {
                    return Err(format!(
                        "{RANGE_UNSUPPORTED_ERROR} el servidor ignoró Range en el segmento {seg_idx}"
                    ));
                }
                if status != reqwest::StatusCode::PARTIAL_CONTENT {
                    retries += 1;
                    if status == reqwest::StatusCode::TOO_MANY_REQUESTS && retries >= 2 {
                        return Err(format!(
                            "{PARALLELISM_REDUCE_ERROR} el hoster limita las conexiones paralelas"
                        ));
                    }
                    if !is_retryable_status(status) || retries > MAX_RETRIES {
                        return Err(format!(
                            "El servidor no respetó el rango del segmento {seg_idx} (código {status})"
                        ));
                    }
                    let backoff = retry_delay(retries, Some(res.headers()));
                    log::warn!(
                        "Segmento {seg_idx} código HTTP {status}, reintentando {retries}/{MAX_RETRIES} en {backoff:?}..."
                    );
                    drop(res);
                    wait_for_retry(backoff, &cancel_flag, &pause_flag).await?;
                    continue;
                }

                validate_partial_response(&res, curr, end, total)
                    .map_err(|error| format!("Respuesta inválida para segmento {seg_idx}: {error}"))?;
                if response_is_html_or_json(res.headers()) {
                    return Err(format!(
                        "El servidor devolvió contenido web en lugar del segmento {seg_idx}"
                    ));
                }

                let mut stream = res.bytes_stream();
                let mut stream_error = None;

                while let Some(chunk_res) = stream.next().await {
                    if cancel_flag.load(Ordering::Relaxed) || pause_flag.load(Ordering::Relaxed) {
                        break;
                    }

                    match chunk_res {
                        Ok(chunk) => {
                            let remaining = end.saturating_sub(curr).saturating_add(1);
                            if chunk.len() as u64 > remaining {
                                return Err(format!(
                                    "El servidor envió datos fuera del rango del segmento {seg_idx}"
                                ));
                            }
                            if let Err(e) = write_at(&file_arc, &chunk, curr) {
                                return Err(format!("Error de disco en segmento {seg_idx}: {e}"));
                            }

                            let chunk_len = chunk.len() as u64;
                            curr += chunk_len;
                            loaded_atomic.fetch_add(chunk_len, Ordering::Relaxed);

                            if let Ok(mut guard) = segments_state.try_lock() {
                                guard[seg_idx].current = curr;
                            }

                            retries = 0;
                        }
                        Err(e) => {
                            stream_error = Some(e);
                            break;
                        }
                    }
                }

                {
                    let mut guard = segments_state.lock().await;
                    guard[seg_idx].current = curr;
                }

                if cancel_flag.load(Ordering::Relaxed) || pause_flag.load(Ordering::Relaxed) {
                    break;
                }

                if let Some(err) = stream_error {
                    retries += 1;
                    if retries > MAX_RETRIES {
                        return Err(format!(
                            "Error en stream del segmento {seg_idx} ({curr}/{end} bytes tras {MAX_RETRIES} reintentos): {err}"
                        ));
                    }
                    let backoff = retry_delay(retries, None);
                    log::warn!(
                        "Corte de stream en segmento {seg_idx} ({curr}/{end} bytes, error: {err}), reanudando automáticamente ({retries}/{MAX_RETRIES}) en {backoff:?}..."
                    );
                    wait_for_retry(backoff, &cancel_flag, &pause_flag).await?;
                    continue;
                }

                if curr <= end {
                    retries += 1;
                    if retries > MAX_RETRIES {
                        return Err(format!(
                            "Stream del segmento {seg_idx} se cerró prematuramente ({curr}/{end} bytes tras {MAX_RETRIES} intentos)"
                        ));
                    }
                    log::info!(
                        "Stream del segmento {seg_idx} completó conexión en {curr}/{end} bytes, continuando segmento..."
                    );
                    wait_for_retry(
                        retry_delay(retries, None),
                        &cancel_flag,
                        &pause_flag,
                    )
                    .await?;
                    continue;
                }
            }

            Ok::<(), String>(())
        });
    }

    let mut last_save = Instant::now();
    let mut last_emit_loaded = initial_loaded;
    let mut last_emit_at = Instant::now();

    loop {
        if cancel_flag.load(Ordering::Relaxed) {
            tasks.abort_all();
            drain_tasks(&mut tasks).await;
            drop(file_arc);
            let _ = tokio::fs::remove_file(part_path).await;
            let _ = tokio::fs::remove_file(meta_path).await;
            return Err("stopped_by_user".to_string());
        }

        if pause_flag.load(Ordering::Relaxed) {
            tasks.abort_all();
            drain_tasks(&mut tasks).await;
            file_arc
                .sync_data()
                .map_err(|error| format!("No se pudo sincronizar la descarga pausada: {error}"))?;
            let guard = segments_state.lock().await;
            let meta = DownloadMeta {
                total,
                segments: guard.clone(),
                validator: validator.clone(),
            };
            drop(guard);
            persist_meta(meta_path, &meta).await?;
            return Err("paused_by_user".to_string());
        }

        let current_loaded = loaded_atomic.load(Ordering::Relaxed);
        let bytes_step =
            current_loaded.saturating_sub(last_emit_loaded) >= HTTP_PROGRESS_EMIT_BYTES;
        let time_step = last_emit_at.elapsed() >= HTTP_PROGRESS_EMIT_INTERVAL;
        let reached_end = current_loaded >= total;

        if (bytes_step && time_step) || reached_end {
            emit_progress(current_loaded, total, false)?;
            last_emit_loaded = current_loaded;
            last_emit_at = Instant::now();
        }

        if last_save.elapsed() >= META_SAVE_INTERVAL {
            if let Ok(guard) = segments_state.try_lock() {
                let meta = DownloadMeta {
                    total,
                    segments: guard.clone(),
                    validator: validator.clone(),
                };
                drop(guard);
                file_arc
                    .sync_data()
                    .map_err(|error| format!("No se pudo sincronizar el progreso: {error}"))?;
                persist_meta(meta_path, &meta).await?;
            }
            last_save = Instant::now();
        }

        if tasks.is_empty() || reached_end {
            break;
        }

        tokio::select! {
            Some(res) = tasks.join_next() => {
                match res {
                    Ok(Ok(())) => {}
                    Ok(Err(e)) => {
                        tasks.abort_all();
                        drain_tasks(&mut tasks).await;
                        drop(file_arc);
                        return Err(e);
                    }
                    Err(e) if !e.is_cancelled() => {
                        tasks.abort_all();
                        drain_tasks(&mut tasks).await;
                        drop(file_arc);
                        return Err(format!("Fallo en tarea de segmento: {e}"));
                    }
                    _ => {}
                }
            }
            _ = tokio::time::sleep(Duration::from_millis(100)) => {}
        }
    }

    let completed_segments = segments_state.lock().await;
    if completed_segments
        .iter()
        .any(|segment| segment.current <= segment.end)
    {
        return Err(
            "La descarga segmentada terminó antes de completar todos los rangos".to_string(),
        );
    }
    drop(completed_segments);

    let final_loaded = loaded_atomic.load(Ordering::Relaxed);
    if final_loaded != total {
        return Err(format!(
            "Descarga segmentada incompleta: {final_loaded} de {total} bytes"
        ));
    }
    emit_progress(final_loaded, total, true)?;
    let _ = tokio::fs::remove_file(meta_path).await;
    drop(file_arc);
    Ok(final_loaded)
}

fn segments_are_valid(segments: &[DownloadSegment], total: u64, count: usize) -> bool {
    if total == 0 || segments.len() != count {
        return false;
    }

    let expected = create_segments(total, count);
    segments
        .iter()
        .zip(expected)
        .enumerate()
        .all(|(index, (saved, expected))| {
            saved.index == index
                && saved.start == expected.start
                && saved.end == expected.end
                && saved.current >= saved.start
                && saved.current <= saved.end.saturating_add(1)
        })
}

async fn persist_meta(path: &Path, meta: &DownloadMeta) -> Result<(), String> {
    write_json_atomically(path, meta)
        .await
        .map_err(|error| format!("No se pudo guardar el progreso de descarga: {error}"))
}

fn is_retryable_status(status: reqwest::StatusCode) -> bool {
    status == reqwest::StatusCode::REQUEST_TIMEOUT
        || status == reqwest::StatusCode::TOO_MANY_REQUESTS
        || status.is_server_error()
}

async fn drain_tasks(tasks: &mut tokio::task::JoinSet<Result<(), String>>) {
    while tasks.join_next().await.is_some() {}
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn create_default_segments_partitions_contiguous_ranges() {
        let total: u64 = 1000;
        let segs = create_default_segments(total);

        assert_eq!(segs.len(), 4);
        assert_eq!(segs[0].start, 0);
        assert_eq!(segs[0].end, 249);

        assert_eq!(segs[1].start, 250);
        assert_eq!(segs[1].end, 499);

        assert_eq!(segs[2].start, 500);
        assert_eq!(segs[2].end, 749);

        assert_eq!(segs[3].start, 750);
        assert_eq!(segs[3].end, 999);
    }

    #[test]
    fn create_default_segments_handles_arbitrary_file_sizes() {
        let total: u64 = 9_741_572_403; // Left 4 Dead 2 size
        let segs = create_default_segments(total);

        assert_eq!(segs.len(), 4);
        assert_eq!(segs[0].start, 0);
        assert_eq!(segs[3].end, total - 1);

        for i in 0..3 {
            assert_eq!(segs[i].end + 1, segs[i + 1].start);
        }
    }
}
