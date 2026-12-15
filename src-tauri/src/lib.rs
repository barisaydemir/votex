//! Votex Tauri backend â€” manyetik anomali + ekran yakalama.

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
#![allow(dead_code)] // KullanÄ±lmayan fonksiyonlar API/gelecek kullanÄ±mÄ± iÃ§in korunuyor

mod analysis;
mod app_identity;
mod app_settings;
mod archive;
mod bt_link;
mod bt_pair;
mod capture;
mod commands;
mod csv_import;
mod dta_bridge;
mod dta_chat;
mod field_labels;
mod geo_permission;
#[cfg(test)]
mod green_line_audit;
mod license;
mod line_rejoin;
mod legacy_mag_json;
mod mag_signal;
mod magnetic;
mod preprocess;
mod prob_client;
mod hint_store;
mod identity_export;
mod session_persist;
mod sdc_model;
mod serial_link;
mod session_record;
mod sdc_reader_mod;
mod sensitivity;
mod shape_templates;
mod soil_profile;
mod structures;
mod surface;
mod tablet_link;
pub mod updater;
mod vision;

use commands::AppState;
use tauri::{Emitter, Manager, RunEvent, WindowEvent};

/// Teşhis: GERÇEK istemcinin (`prob_client`) gördüğü motor durumunu JSON döndürür.
///
/// Yalnız yerel teşhis/prova uçları okur (`src/bin/prob_probe.rs`); uygulama
/// yolu bu fonksiyonu kullanmaz — ikinci bir durum kuralı yazılmadı.
pub fn prob_engine_status_json() -> String {
    let st = prob_client::probe_status();
    serde_json::json!({
        "online": st.online,
        "label": st.label,
        "version": st.version,
        "policyId": st.policy_id,
        "phase": st.phase,
        "addr": st.addr,
        "fallback": st.fallback,
    })
    .to_string()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(AppState::default())
        .manage(crate::dta_chat::new_ring())
        .setup(|app| {
            dta_bridge::start_bridge(app.handle().clone());
            // Tablet hattı: köprü (1422) + gömülü arayüzü servis eden tablet
            // sayfası (1421) uygulama açılışında kendiliğinden açılır — ayrı
            // `npm run relay`/`dev:tablet` gerekmez (0.4.481'de ölçülen eksik).
            tablet_link::start(app.handle().clone());
            // #1: tarayıcı konumu izin kararı uygulamanın elinde — WebView2
            // `PermissionRequested` köprüsü ana pencereye kurulur.
            app.manage(geo_permission::GeoPermissionState::default());
            if let Some(window) = app.get_webview_window("main") {
                geo_permission::install(app.handle(), &window);
            }
            // Son kayÄ±tlÄ± 3D oturum + DTA ipuÃ§larÄ±nÄ± yÃ¼kle
            if let Some(work) = session_persist::load_work() {
                let state = app.state::<AppState>();
                if let Some(session) = work.session {
                    if let Ok(mut guard) = state.last_session.lock() {
                        *guard = Some(session.clone());
                    }
                    if let Ok(map_id) = crate::hint_store::map_fingerprint(&session.image_base64)
                    {
                        let restored = {
                            let from_store = crate::hint_store::hints_for_map(&map_id);
                            if !from_store.is_empty() {
                                from_store
                            } else if work.hints_map_id.as_deref() == Some(map_id.as_str()) {
                                work.hints
                            } else {
                                Vec::new()
                            }
                        };
                        if let Ok(mut guard) = state.dta_hints.lock() {
                            *guard = restored;
                        }
                        if let Ok(mut mid) = state.dta_hints_map_id.lock() {
                            *mid = Some(map_id);
                        }
                        state.dta_last_hint_count.store(
                            state
                                .dta_hints
                                .lock()
                                .map(|h| h.len() as u64)
                                .unwrap_or(0),
                            std::sync::atomic::Ordering::Relaxed,
                        );
                    }
                } else if let Ok(mut hints) = state.dta_hints.lock() {
                    *hints = Vec::new();
                }
                if let Some(surface) = work.surface {
                    let _ = app.emit(
                        "dta-guide",
                        serde_json::json!({
                            "ok": true,
                            "hintCount": state.dta_last_hint_count.load(std::sync::atomic::Ordering::Relaxed),
                            "message": "Son kayÄ±tlÄ± 3D yÃ¼klendi",
                            "surface": surface,
                            "restored": true,
                        }),
                    );
                }
            }
            commands::dta_cmds::spawn_auto_launch_dta(app.handle().clone());
            crate::prob_client::spawn_auto_launch_prob(app.handle().clone());
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { .. } = event {
                // Ana pencere kapanÄ±rken DTA'yÄ± da kapat
                if window.label() == "main" {
                    app_settings::shutdown_owned_dta();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::capture_cmds::capture_sensor_frame,
            commands::magnetic_cmds::analyze_raw_magnetic,
            commands::magnetic_cmds::lock_magnetic_scale,
            commands::magnetic_cmds::get_legend,
            commands::magnetic_cmds::run_demo_analysis,
            commands::image_cmds::analyze_uploaded_image,
            commands::image_cmds::build_surface_3d,
            commands::image_cmds::pick_image_file,
            commands::csv_cmds::analyze_csv_data,
            commands::csv_cmds::build_surface_from_csv,
            commands::csv_cmds::pick_csv_file,
            commands::csv_cmds::parse_excel_data,
            commands::csv_cmds::analyze_legacy_dik_json,
            commands::csv_cmds::level_legacy_mag_json,
            commands::csv_cmds::pick_legacy_dik_json,
            commands::csv_cmds::pick_legacy_input,
            commands::hybrid_cmds::pick_hybrid_inputs,
            commands::bt_cmds::bt_scan,
            commands::bt_cmds::bt_connect,
            commands::bt_cmds::bt_disconnect,
            commands::bt_cmds::bt_link_status,
            commands::bt_cmds::bt_pair_list,
            commands::bt_cmds::bt_pair_device,
            commands::link_cmds::link_ports,
            commands::link_cmds::link_probe,
            commands::link_cmds::link_scan_ports,
            commands::link_cmds::link_connect,
            commands::link_cmds::link_disconnect,
            commands::link_cmds::link_status,
            commands::link_cmds::set_device_link_prefs,
            commands::link_cmds::set_device_field_roles,
            commands::link_cmds::set_device_profile,
            commands::link_cmds::link_record_start,
            commands::link_cmds::link_record_stop,
            commands::link_cmds::link_record_rotate,
            commands::link_cmds::link_record_heading_ref,
            commands::link_cmds::link_record_capture,
            commands::link_cmds::link_record_status,
            commands::link_cmds::session_recording_library,
            commands::link_cmds::session_recording_export,
            commands::link_cmds::pick_export_folder,
            commands::link_cmds::session_recording_open_folder,
            commands::link_cmds::pick_session_recording,
            commands::link_cmds::load_session_recording,
            commands::link_cmds::load_session_recording_chain,
            commands::link_cmds::save_recording_analysis,
            commands::link_cmds::load_recording_analysis,
            commands::link_cmds::save_recording_label,
            commands::link_cmds::save_field_label,
            commands::link_cmds::field_labels,
            commands::link_cmds::field_label_summary,
            commands::link_cmds::save_identity_windows,
            commands::mag_cmds::mag_signal_push,
            commands::mag_cmds::mag_signal_reset,
            commands::get_dta_link_status,
            commands::tablet_cmds::tablet_lan_report,
            commands::dta_cmds::get_app_settings,
            commands::dta_cmds::set_dta_launch_path,
            commands::dta_cmds::set_auto_launch_dta,
            commands::dta_cmds::set_soil_profile,
            commands::dta_cmds::set_soil_correction_enabled,
            commands::dta_cmds::set_structures_through_red,
            commands::dta_cmds::set_hints_3d_visible,
            commands::dta_cmds::set_map_scale,
            commands::dta_cmds::suggest_map_scale,
            commands::dta_cmds::set_legacy_depth_params,
            commands::dta_cmds::set_dta_panel_auto_collapse,
            commands::dta_cmds::request_dta_window,
            commands::dta_cmds::set_legacy_depth_calib_notes,
            commands::dta_cmds::set_legacy_learned_thresholds,
            commands::dta_cmds::set_legacy_field_sessions,
            commands::dta_cmds::set_csv_filter_prefs,
            commands::dta_cmds::deep_structure_scan,
            commands::dta_cmds::staged_depth_scan,
            commands::dta_cmds::water_yellow_scan,
            commands::dta_cmds::water_blue_scan,
            commands::dta_cmds::pick_dta_launch_path,
            commands::dta_cmds::launch_dta,
            commands::dta_cmds::interpret_votex_screen,
            commands::dta_cmds::send_dta_panel_message,
            commands::dta_cmds::request_dta_report,
            commands::dta_cmds::publish_live_state,
            commands::dta_cmds::set_dta_device_profile,
            commands::dta_cmds::get_dta_chat_since,
            commands::dta_cmds::get_dta_chat_pending,
            commands::dta_cmds::get_map_dta_hints,
            commands::dta_cmds::set_map_dta_hints_enabled,
            commands::dta_cmds::add_contact_hints,
            commands::dta_cmds::generate_analysis_reports,
            commands::dta_cmds::save_file_dialog,
            commands::prob_cmds::get_prob_engine_status,
            commands::prob_cmds::launch_prob_engine,
            commands::prob_cmds::set_prob_profile,
            commands::prob_cmds::set_auto_launch_prob,
            commands::prob_cmds::set_prob_fallback,
            commands::license_cmds::get_license_status,
            commands::license_cmds::get_machine_hwid_short,
            commands::license_cmds::activate_license,
            commands::archive_cmds::list_archive,
            commands::archive_cmds::load_archive,
            commands::archive_cmds::save_legacy_archive,
            commands::archive_cmds::load_legacy_archive,
            commands::archive_cmds::attach_field_report,
            commands::archive_cmds::attach_session_record,
            commands::archive_cmds::load_archive_recording,
            commands::archive_cmds::reveal_archive_recording,
            commands::archive_cmds::set_structure_labels,
            commands::archive_cmds::delete_archive,
            geo_permission::respond_geo_permission,
            commands::update_cmds::get_app_version,
            commands::update_cmds::get_update_status,
            commands::update_cmds::pick_update_package,
            commands::update_cmds::set_update_package_path,
            commands::update_cmds::apply_suite_update,
        ])
        .build(tauri::generate_context!())
        .expect("Votex baÅŸlatÄ±lamadÄ±")
        .run(|_app, event| {
            match event {
                RunEvent::ExitRequested { .. } | RunEvent::Exit => {
                    app_settings::shutdown_owned_dta();
                }
                _ => {}
            }
        });
}

