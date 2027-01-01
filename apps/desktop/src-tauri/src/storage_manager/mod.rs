//! Visual Storage Manager & Move Game to Disk backend module.
//!
//! Provides non-blocking disk and library storage inspection, safe cross-volume
//! and same-volume game relocation with cancellation and rollback, and safe
//! local backup and cache cleanup.

pub mod cleanup;
pub mod commands;
pub mod inventory;
pub mod models;
pub mod mover;
pub mod safety;
