// Now playing on Windows: what Spotify or Apple Music is playing, read from the
// system media transport controls (the same source as the volume flyout), and
// each app's volume from its audio session.
//
// macOS reads the apps over AppleScript from the frontend (lib/nowplaying.ts),
// so there these commands just report that they aren't available.
//
// The frontend polls `media_sessions` about once a second while a Now playing
// widget is on screen. Artwork is only sent when the track changes: the caller
// lists the track ids it already has art for and gets "=" back for those.

use serde::{Deserialize, Serialize};

/// One app's answer; the same shape lib/nowplaying.ts parses from AppleScript.
#[cfg_attr(not(windows), allow(dead_code))]
#[derive(Serialize, Default, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Sample {
    source: String,
    /// playing | paused | stopped
    state: String,
    title: String,
    artist: String,
    album: String,
    duration_ms: f64,
    position_ms: f64,
    id: String,
    /// a data: URL, "" for none, "=" for "the one you already have"
    art: String,
    /// 0–100, or -1 when the app has no audio session right now
    volume: i32,
    muted: bool,
    shuffle: bool,
    /// off | all | one
    repeat: String,
}

/// A transport command, as lib/nowplaying.ts sends it.
#[cfg_attr(not(windows), allow(dead_code))]
#[derive(Deserialize, Debug)]
#[serde(tag = "do", rename_all = "lowercase")]
pub enum Command {
    Playpause,
    Next,
    Previous,
    Seek { ms: f64 },
    Volume { value: f64 },
    Mute { on: bool },
    Shuffle { on: bool },
    Repeat { mode: String },
    Like { on: bool },
}

#[tauri::command]
pub async fn media_sessions(known: Vec<String>) -> Result<Vec<Sample>, String> {
    tauri::async_runtime::spawn_blocking(move || imp::read(&known))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn media_control(source: String, command: Command) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || imp::control(&source, command))
        .await
        .map_err(|e| e.to_string())?
}

/// Which of our sources a media session belongs to, by its app id:
/// `Spotify.exe` / `SpotifyAB.SpotifyMusic_…!Spotify` and
/// `AppleInc.AppleMusicWin_…!App` (or the old iTunes).
#[cfg_attr(not(windows), allow(dead_code))]
fn source_of(app_id: &str) -> Option<&'static str> {
    let a = app_id.to_ascii_lowercase();
    if a.contains("spotify") {
        Some("spotify")
    } else if a.contains("applemusic") || a.contains("itunes") {
        Some("music")
    } else {
        None
    }
}

/// Process image names whose audio session is the app's volume.
#[cfg_attr(not(windows), allow(dead_code))]
fn exe_of(source: &str) -> &'static [&'static str] {
    match source {
        "spotify" => &["spotify.exe"],
        "music" => &["applemusic.exe", "itunes.exe"],
        _ => &[],
    }
}

#[cfg(not(windows))]
mod imp {
    use super::{Command, Sample};
    pub fn read(_known: &[String]) -> Result<Vec<Sample>, String> {
        Err("unsupported".into())
    }
    pub fn control(_source: &str, _c: Command) -> Result<(), String> {
        Err("unsupported".into())
    }
}

#[cfg(windows)]
mod imp {
    use super::{exe_of, source_of, Command, Sample};
    use base64::Engine;
    use std::time::{SystemTime, UNIX_EPOCH};
    use windows::core::{Interface, PWSTR};
    use windows::Media::Control::{
        GlobalSystemMediaTransportControlsSession as Session,
        GlobalSystemMediaTransportControlsSessionManager as Manager,
        GlobalSystemMediaTransportControlsSessionPlaybackStatus as Status,
    };
    use windows::Media::MediaPlaybackAutoRepeatMode as RepeatMode;
    use windows::Storage::Streams::DataReader;
    use windows::Win32::Foundation::{CloseHandle, HANDLE};
    use windows::Win32::Media::Audio::{
        eMultimedia, eRender, IAudioSessionControl2, IAudioSessionManager2, IMMDeviceEnumerator,
        ISimpleAudioVolume, MMDeviceEnumerator,
    };
    use windows::Win32::System::Com::{
        CoCreateInstance, CoInitializeEx, CLSCTX_ALL, COINIT_MULTITHREADED,
    };
    use windows::Win32::System::Threading::{
        OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32,
        PROCESS_QUERY_LIMITED_INFORMATION,
    };

    fn err(e: windows::core::Error) -> String {
        e.message().to_string()
    }

    /// 100 ns ticks since 1601 (a WinRT DateTime), for now.
    fn now_ticks() -> i64 {
        let d = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default();
        (d.as_nanos() / 100) as i64 + 116_444_736_000_000_000
    }

    fn sessions() -> Result<Vec<(&'static str, Session)>, String> {
        let mgr = Manager::RequestAsync().map_err(err)?.join().map_err(err)?;
        let list = mgr.GetSessions().map_err(err)?;
        let mut out: Vec<(&'static str, Session)> = Vec::new();
        for s in list {
            let id = s
                .SourceAppUserModelId()
                .map(|h| h.to_string())
                .unwrap_or_default();
            if let Some(src) = source_of(&id) {
                // one session per app (Spotify can briefly show two)
                if !out.iter().any(|(x, _)| *x == src) {
                    out.push((src, s));
                }
            }
        }
        Ok(out)
    }

    fn artwork(s: &Session) -> Option<String> {
        let props = s.TryGetMediaPropertiesAsync().ok()?.join().ok()?;
        let thumb = props.Thumbnail().ok()?;
        let stream = thumb.OpenReadAsync().ok()?.join().ok()?;
        let size = stream.Size().ok()? as u32;
        if size == 0 || size > 8 * 1024 * 1024 {
            return None;
        }
        let ctype = stream
            .ContentType()
            .map(|h| h.to_string())
            .ok()
            .filter(|t| t.starts_with("image/"))
            .unwrap_or_else(|| "image/jpeg".into());
        let reader = DataReader::CreateDataReader(&stream).ok()?;
        reader.LoadAsync(size).ok()?.join().ok()?;
        let mut buf = vec![0u8; size as usize];
        reader.ReadBytes(&mut buf).ok()?;
        let b64 = base64::engine::general_purpose::STANDARD.encode(&buf);
        Some(format!("data:{ctype};base64,{b64}"))
    }

    fn sample(src: &str, s: &Session, known: &[String]) -> Option<Sample> {
        let info = s.GetPlaybackInfo().ok()?;
        let status = info.PlaybackStatus().ok()?;
        let state = if status == Status::Playing {
            "playing"
        } else if status == Status::Paused {
            "paused"
        } else {
            return Some(Sample {
                source: src.into(),
                state: "stopped".into(),
                ..Default::default()
            });
        };
        let props = s.TryGetMediaPropertiesAsync().ok()?.join().ok()?;
        let title = props.Title().map(|h| h.to_string()).unwrap_or_default();
        let artist = props.Artist().map(|h| h.to_string()).unwrap_or_default();
        let album = props
            .AlbumTitle()
            .map(|h| h.to_string())
            .unwrap_or_default();
        if title.is_empty() && artist.is_empty() {
            // between tracks (or an ad): nothing worth showing yet
            return Some(Sample {
                source: src.into(),
                state: "stopped".into(),
                ..Default::default()
            });
        }
        let id = format!("{title}\u{1f}{artist}\u{1f}{album}");

        // the timeline is a snapshot from when the app last reported it:
        // move it on to now while playing
        let (mut position, mut duration) = (0f64, 0f64);
        if let Ok(tl) = s.GetTimelineProperties() {
            let start = tl.StartTime().map(|t| t.Duration).unwrap_or(0);
            let end = tl.EndTime().map(|t| t.Duration).unwrap_or(0);
            let mut pos = tl.Position().map(|t| t.Duration).unwrap_or(0) - start;
            if state == "playing" {
                if let Ok(at) = tl.LastUpdatedTime() {
                    let since = now_ticks() - at.UniversalTime;
                    if since > 0 && since < 10 * 60 * 10_000_000 {
                        pos += since;
                    }
                }
            }
            duration = ((end - start).max(0) / 10_000) as f64;
            position = (pos.max(0) / 10_000) as f64;
            if duration > 0.0 {
                position = position.min(duration);
            }
        }

        let shuffle = info
            .IsShuffleActive()
            .and_then(|r| r.Value())
            .unwrap_or(false);
        let repeat = match info.AutoRepeatMode().and_then(|r| r.Value()) {
            Ok(m) if m == RepeatMode::Track => "one",
            Ok(m) if m == RepeatMode::List => "all",
            _ => "off",
        };
        let art = if known.iter().any(|k| *k == id) {
            "=".to_string()
        } else {
            artwork(s).unwrap_or_default()
        };
        let (volume, muted) = match app_volume(src) {
            Some(v) => {
                let level = unsafe { v.GetMasterVolume() }.unwrap_or(1.0);
                let mute = unsafe { v.GetMute() }.map(|b| b.as_bool()).unwrap_or(false);
                ((level * 100.0).round() as i32, mute)
            }
            None => (-1, false),
        };
        Some(Sample {
            source: src.into(),
            state: state.into(),
            title,
            artist,
            album,
            duration_ms: duration,
            position_ms: position,
            id,
            art,
            volume,
            muted,
            shuffle,
            repeat: repeat.into(),
        })
    }

    pub fn read(known: &[String]) -> Result<Vec<Sample>, String> {
        let list = sessions()?;
        Ok(list
            .iter()
            .filter_map(|(src, s)| sample(src, s, known))
            .collect())
    }

    pub fn control(source: &str, c: Command) -> Result<(), String> {
        match c {
            Command::Volume { value } => {
                let v = app_volume(source).ok_or("no audio session")?;
                let level = (value / 100.0).clamp(0.0, 1.0) as f32;
                unsafe { v.SetMasterVolume(level, std::ptr::null()) }.map_err(err)?;
                if level > 0.0 {
                    let _ = unsafe { v.SetMute(false, std::ptr::null()) };
                }
                return Ok(());
            }
            Command::Mute { on } => {
                let v = app_volume(source).ok_or("no audio session")?;
                return unsafe { v.SetMute(on, std::ptr::null()) }.map_err(err);
            }
            Command::Like { .. } => return Err("unsupported".into()),
            _ => {}
        }
        let list = sessions()?;
        let s = &list
            .iter()
            .find(|(src, _)| *src == source)
            .ok_or("not playing")?
            .1;
        let op = match c {
            Command::Playpause => s.TryTogglePlayPauseAsync(),
            Command::Next => s.TrySkipNextAsync(),
            Command::Previous => s.TrySkipPreviousAsync(),
            Command::Seek { ms } => {
                let start = s
                    .GetTimelineProperties()
                    .and_then(|t| t.StartTime())
                    .map(|t| t.Duration)
                    .unwrap_or(0);
                s.TryChangePlaybackPositionAsync(start + (ms.max(0.0) * 10_000.0) as i64)
            }
            Command::Shuffle { on } => s.TryChangeShuffleActiveAsync(on),
            Command::Repeat { mode } => s.TryChangeAutoRepeatModeAsync(match mode.as_str() {
                "one" => RepeatMode::Track,
                "all" => RepeatMode::List,
                _ => RepeatMode::None,
            }),
            _ => unreachable!(),
        };
        op.map_err(err)?.join().map_err(err)?;
        Ok(())
    }

    // ---------- per-app volume (Core Audio sessions) ----------

    fn image_name(pid: u32) -> Option<String> {
        unsafe {
            let h: HANDLE = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
            let mut buf = [0u16; 512];
            let mut len = buf.len() as u32;
            let ok = QueryFullProcessImageNameW(
                h,
                PROCESS_NAME_WIN32,
                PWSTR(buf.as_mut_ptr()),
                &mut len,
            );
            let _ = CloseHandle(h);
            ok.ok()?;
            let path = String::from_utf16_lossy(&buf[..len as usize]);
            path.rsplit(['\\', '/'])
                .next()
                .map(|s| s.to_ascii_lowercase())
        }
    }

    /// The volume control of the app's audio session on the default output.
    fn app_volume(source: &str) -> Option<ISimpleAudioVolume> {
        let exes = exe_of(source);
        unsafe {
            // fine if COM is already up on this thread
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
            let devices: IMMDeviceEnumerator =
                CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL).ok()?;
            let device = devices.GetDefaultAudioEndpoint(eRender, eMultimedia).ok()?;
            let mgr: IAudioSessionManager2 = device.Activate(CLSCTX_ALL, None).ok()?;
            let list = mgr.GetSessionEnumerator().ok()?;
            for i in 0..list.GetCount().ok()? {
                let Ok(ctl) = list.GetSession(i) else {
                    continue;
                };
                let Ok(ctl2) = ctl.cast::<IAudioSessionControl2>() else {
                    continue;
                };
                let Ok(pid) = ctl2.GetProcessId() else {
                    continue;
                };
                if pid == 0 {
                    continue;
                }
                if let Some(name) = image_name(pid) {
                    if exes.contains(&name.as_str()) {
                        return ctl.cast::<ISimpleAudioVolume>().ok();
                    }
                }
            }
            None
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn knows_the_apps() {
        assert_eq!(source_of("Spotify.exe"), Some("spotify"));
        assert_eq!(
            source_of("SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify"),
            Some("spotify")
        );
        assert_eq!(
            source_of("AppleInc.AppleMusicWin_nzyj5cx40ttqa!App"),
            Some("music")
        );
        assert_eq!(
            source_of("Microsoft.ZuneMusic_8wekyb3d8bbwe!Microsoft.ZuneMusic"),
            None
        );
        assert_eq!(source_of("chrome.exe"), None);
    }

    #[test]
    fn commands_parse() {
        let c: Command = serde_json::from_str(r#"{"do":"seek","ms":1500}"#).unwrap();
        assert!(matches!(c, Command::Seek { ms } if ms == 1500.0));
        let c: Command = serde_json::from_str(r#"{"do":"playpause"}"#).unwrap();
        assert!(matches!(c, Command::Playpause));
        let c: Command = serde_json::from_str(r#"{"do":"repeat","mode":"one"}"#).unwrap();
        assert!(matches!(c, Command::Repeat { mode } if mode == "one"));
    }
}
