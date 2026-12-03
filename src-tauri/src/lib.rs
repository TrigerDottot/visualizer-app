use std::{
  fs::File,
  io::{Read, Write},
  path::{Path, PathBuf},
};

use base64::{engine::general_purpose::STANDARD as BASE64, Engine};
use serde::{Deserialize, Serialize};
use thiserror::Error;
use zip::{write::SimpleFileOptions, ZipArchive, ZipWriter};

#[derive(Debug, Error)]
enum AppError {
  #[error("No se pudo abrir el proyecto: {0}")]
  Io(#[from] std::io::Error),
  #[error("El archivo de proyecto no es válido: {0}")]
  Archive(String),
  #[error("El proyecto no contiene project.json")]
  MissingProject,
  #[error("El proyecto usa una versión no compatible")]
  UnsupportedVersion,
  #[error("No se pudo exportar el video: {0}")]
  Export(String),
}

impl serde::Serialize for AppError {
  fn serialize<S>(&self, serializer: S) -> Result<S::Ok, S::Error>
  where S: serde::Serializer {
    serializer.serialize_str(&self.to_string())
  }
}

#[derive(Debug, Serialize, Deserialize)]
struct ProjectArchive {
  project_json: String,
  resources: Vec<String>,
}

fn validate_project(project_json: &str) -> Result<(), AppError> {
  let value: serde_json::Value = serde_json::from_str(project_json)
    .map_err(|error| AppError::Archive(error.to_string()))?;
  if value.get("version").and_then(|v| v.as_u64()) != Some(1) {
    return Err(AppError::UnsupportedVersion);
  }
  Ok(())
}

#[tauri::command]
fn save_project(path: String, project_json: String) -> Result<(), AppError> {
  validate_project(&project_json)?;
  let file = File::create(path)?;
  let mut archive = ZipWriter::new(file);
  let options = SimpleFileOptions::default().compression_method(zip::CompressionMethod::Deflated);
  archive.start_file("project.json", options).map_err(|e| AppError::Archive(e.to_string()))?;
  archive.write_all(project_json.as_bytes())?;
  archive.start_file("metadata.json", options).map_err(|e| AppError::Archive(e.to_string()))?;
  archive.write_all(br#"{"format":"vproj","version":1}"#)?;
  archive.finish().map_err(|e| AppError::Archive(e.to_string()))?;
  Ok(())
}

#[tauri::command]
fn open_project(path: String) -> Result<ProjectArchive, AppError> {
  let file = File::open(&path)?;
  match ZipArchive::new(file) {
    Ok(mut archive) => {
      let mut project_json = String::new();
      {
        let mut project = archive.by_name("project.json").map_err(|_| AppError::MissingProject)?;
        project.read_to_string(&mut project_json)?;
      }
      validate_project(&project_json)?;
      let resources = archive.file_names().map(str::to_string).filter(|name| name != "project.json").collect();
      Ok(ProjectArchive { project_json, resources })
    }
    Err(_) => {
      let project_json = std::fs::read_to_string(&path)?;
      validate_project(&project_json)?;
      Ok(ProjectArchive {
        project_json,
        resources: vec![],
      })
    }
  }
}

#[tauri::command]
fn pick_open_project_path() -> Result<Option<String>, AppError> {
  let output = std::process::Command::new("zenity")
    .args(["--file-selection", "--title=Abrir proyecto", "--file-filter=Proyectos (*.vproj *.json) | *.vproj *.json"])
    .output();
  match output {
    Ok(out) if out.status.success() => {
      let path = String::from_utf8_lossy(&out.stdout).trim().to_string();
      if path.is_empty() { Ok(None) } else { Ok(Some(path)) }
    }
    _ => Ok(None),
  }
}

#[tauri::command]
fn pick_save_project_path(default_name: String) -> Result<Option<String>, AppError> {
  let filename = format!("{default_name}.vproj");
  let output = std::process::Command::new("zenity")
    .args(["--file-selection", "--save", "--confirm-overwrite", "--title=Guardar proyecto"])
    .arg(format!("--filename={filename}"))
    .output();
  match output {
    Ok(out) if out.status.success() => {
      let mut path = String::from_utf8_lossy(&out.stdout).trim().to_string();
      if path.is_empty() { return Ok(None); }
      if !path.ends_with(".vproj") && !path.ends_with(".json") {
        path.push_str(".vproj");
      }
      Ok(Some(path))
    }
    _ => Ok(None),
  }
}

#[tauri::command]
fn pick_video_export_path(default_name: String) -> Result<Option<String>, AppError> {
  let filename = format!("{default_name}.mp4");
  let output = std::process::Command::new("zenity")
    .args(["--file-selection", "--save", "--confirm-overwrite", "--title=Exportar video"])
    .arg(format!("--filename={filename}"))
    .output();
  match output {
    Ok(out) if out.status.success() => {
      let mut path = String::from_utf8_lossy(&out.stdout).trim().to_string();
      if path.is_empty() { return Ok(None); }
      if !path.ends_with(".mp4") {
        path.push_str(".mp4");
      }
      Ok(Some(path))
    }
    _ => Ok(None),
  }
}

#[tauri::command]
fn check_ffmpeg() -> Result<String, AppError> {
  let output = std::process::Command::new("ffmpeg").arg("-version").output()?;
  if !output.status.success() {
    return Err(AppError::Archive("FFmpeg no está disponible en el sistema.".into()));
  }
  Ok(String::from_utf8_lossy(&output.stdout).lines().next().unwrap_or_default().to_string())
}

fn export_output_path(project_name: &str) -> Result<PathBuf, AppError> {
  let safe_name: String = project_name
    .chars()
    .map(|character| if character.is_ascii_alphanumeric() || matches!(character, ' ' | '-' | '_' | '.') { character } else { ' ' })
    .collect::<String>()
    .split_whitespace()
    .collect::<Vec<_>>()
    .join(" ");
  let file_name = if safe_name.is_empty() { "visualizer-export".to_string() } else { safe_name };
  let downloads = std::env::var("HOME").map(|h| Path::new(&h).join("Downloads")).unwrap_or_else(|_| PathBuf::from("/home/main/Downloads"));
  Ok(downloads.join(format!("{file_name}.mp4")))
}

fn decode_data_url(data_url: &str, label: &str) -> Result<Vec<u8>, AppError> {
  let encoded = data_url
    .split_once(',')
    .map(|(_, value)| value)
    .ok_or_else(|| AppError::Export(format!("{label} no tiene un formato válido.")))?;
  BASE64.decode(encoded).map_err(|error| AppError::Export(format!("No se pudo leer {label}: {error}")))
}

#[tauri::command]
fn export_video(
  video_data_url: String,
  audio_data_url: String,
  project_name: String,
  custom_path: Option<String>,
  audio_start: Option<f64>,
  audio_duration: Option<f64>,
  fade_in: Option<f64>,
  fade_out: Option<f64>,
) -> Result<String, AppError> {
  let output_path = match custom_path.filter(|p| !p.trim().is_empty()) {
    Some(custom) => PathBuf::from(custom),
    None => export_output_path(&project_name)?,
  };
  if let Some(parent) = output_path.parent() {
    std::fs::create_dir_all(parent)?;
  }
  let temp_dir = std::env::temp_dir();
  let stem = format!("visualizer-export-{}", std::process::id());
  let video_path = temp_dir.join(format!("{stem}.webm"));
  let audio_path = temp_dir.join(format!("{stem}.audio"));
  std::fs::write(&video_path, decode_data_url(&video_data_url, "el video")?)?;
  std::fs::write(&audio_path, decode_data_url(&audio_data_url, "el audio")?)?;

  let mut cmd = std::process::Command::new("ffmpeg");
  cmd.args(["-y", "-i"]).arg(&video_path);

  if let Some(start) = audio_start {
    if start > 0.0 {
      cmd.args(["-ss", &format!("{start:.3}")]);
    }
  }
  cmd.args(["-i"]).arg(&audio_path);
  if let Some(duration) = audio_duration {
    if duration > 0.0 {
      cmd.args(["-t", &format!("{duration:.3}")]);
    }
  }

  cmd.args(["-map", "0:v:0", "-map", "1:a:0", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest"]);

  let mut filter_parts: Vec<String> = Vec::new();
  if let Some(fi) = fade_in {
    if fi > 0.0 {
      filter_parts.push(format!("afade=t=in:st=0:d={fi:.3}"));
    }
  }
  if let (Some(fo), Some(dur)) = (fade_out, audio_duration) {
    if fo > 0.0 && dur > fo {
      let start_out = dur - fo;
      filter_parts.push(format!("afade=t=out:st={start_out:.3}:d={fo:.3}"));
    }
  }
  if !filter_parts.is_empty() {
    cmd.args(["-af", &filter_parts.join(",")]);
  }

  cmd.arg(&output_path);

  let result = cmd.output();
  let _ = std::fs::remove_file(&video_path);
  let _ = std::fs::remove_file(&audio_path);
  let output = result.map_err(|error| AppError::Export(error.to_string()))?;
  if !output.status.success() {
    return Err(AppError::Export(String::from_utf8_lossy(&output.stderr).trim().to_string()));
  }
  Ok(output_path.to_string_lossy().to_string())
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn builds_export_path_with_safe_project_name() {
    let path = export_output_path("Mi proyecto: prueba/01").unwrap();
    assert!(path.to_string_lossy().ends_with("Mi proyecto prueba 01.mp4"));
  }

  #[test]
  fn saves_and_opens_zip_project_archive() {
    let temp_dir = std::env::temp_dir();
    let file_path = temp_dir.join(format!("test_project_{}.vproj", std::process::id()));
    let project_json = r#"{"version":1,"name":"Test Project"}"#;

    save_project(file_path.to_string_lossy().to_string(), project_json.to_string()).unwrap();
    let archive = open_project(file_path.to_string_lossy().to_string()).unwrap();

    assert_eq!(archive.project_json, project_json);
    let _ = std::fs::remove_file(&file_path);
  }

  #[test]
  fn opens_raw_json_project_fallback() {
    let temp_dir = std::env::temp_dir();
    let file_path = temp_dir.join(format!("test_raw_project_{}.vproj", std::process::id()));
    let project_json = r#"{"version":1,"name":"Test Raw JSON"}"#;

    std::fs::write(&file_path, project_json).unwrap();
    let archive = open_project(file_path.to_string_lossy().to_string()).unwrap();

    assert_eq!(archive.project_json, project_json);
    let _ = std::fs::remove_file(&file_path);
  }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    .invoke_handler(tauri::generate_handler![
      save_project,
      open_project,
      check_ffmpeg,
      export_video,
      pick_open_project_path,
      pick_save_project_path,
      pick_video_export_path
    ])
    .setup(|app| {
      if cfg!(debug_assertions) {
        app.handle().plugin(
          tauri_plugin_log::Builder::default()
            .level(log::LevelFilter::Info)
            .build(),
        )?;
      }
      Ok(())
    })
    .run(tauri::generate_context!())
    .expect("error while building tauri application");
}
