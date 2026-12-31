//! FFI C bindings para abstraer la criptografía de moonlight-common-c.
//! En lugar de compilar OpenSSL o MbedTLS en C, implementamos las 5 funciones
//! requeridas por la plataforma C nativamente en Rust usando crates modernos.

use aes::cipher::{BlockDecryptMut, BlockEncryptMut, KeyInit, KeyIvInit};
use aes_gcm::{
    aead::{
        generic_array::typenum::consts::{U12, U16},
        Aead, Payload,
    },
    Aes128Gcm, Nonce,
};
use cbc::{Decryptor, Encryptor};
use rand::RngCore;
use std::ffi::c_void;
use std::slice;

// Constantes de moonlight-common-c
const ALGORITHM_AES_CBC: i32 = 1;
const ALGORITHM_AES_GCM: i32 = 2;

const _CIPHER_FLAG_RESET_IV: i32 = 0x01;
#[allow(dead_code)]
const CIPHER_FLAG_FINISH: i32 = 0x02;
const CIPHER_FLAG_PAD_TO_BLOCK_SIZE: i32 = 0x04;

type Aes128CbcEnc = Encryptor<aes::Aes128>;
type Aes128CbcDec = Decryptor<aes::Aes128>;

pub struct RustCryptoContext {
    pub initialized: bool,
    pub is_encrypt: bool,
    pub algorithm: i32,
    pub key: Vec<u8>,
    pub iv: Vec<u8>,
}

#[no_mangle]
pub extern "C" fn PltCreateCryptoContext() -> *mut c_void {
    let ctx = Box::new(RustCryptoContext {
        initialized: false,
        is_encrypt: false,
        algorithm: 0,
        key: Vec::new(),
        iv: Vec::new(),
    });
    Box::into_raw(ctx) as *mut c_void
}

#[no_mangle]
pub extern "C" fn PltDestroyCryptoContext(ctx_ptr: *mut c_void) {
    if !ctx_ptr.is_null() {
        unsafe {
            let _ = Box::from_raw(ctx_ptr as *mut RustCryptoContext);
        }
    }
}

#[no_mangle]
pub extern "C" fn PltGenerateRandomData(data: *mut u8, length: i32) {
    if data.is_null() || length <= 0 {
        return;
    }
    let slice = unsafe { slice::from_raw_parts_mut(data, length as usize) };
    rand::thread_rng().fill_bytes(slice);
}

#[no_mangle]
pub extern "C" fn PltEncryptMessage(
    ctx_ptr: *mut c_void,
    algorithm: i32,
    flags: i32,
    key_ptr: *const u8,
    key_length: i32,
    iv_ptr: *const u8,
    iv_length: i32,
    tag_ptr: *mut u8,
    tag_length: i32,
    input_data_ptr: *const u8,
    input_data_length: i32,
    output_data_ptr: *mut u8,
    output_data_length_ptr: *mut i32,
) -> bool {
    if ctx_ptr.is_null() || output_data_ptr.is_null() || output_data_length_ptr.is_null() {
        return false;
    }

    let Ok(key_len_usize) = usize::try_from(key_length) else {
        return false;
    };
    let Ok(iv_len_usize) = usize::try_from(iv_length) else {
        return false;
    };
    let Ok(tag_len_usize) = usize::try_from(tag_length) else {
        return false;
    };

    if (key_len_usize > 0 && key_ptr.is_null()) || (iv_len_usize > 0 && iv_ptr.is_null()) {
        return false;
    }

    let ctx = unsafe { &mut *(ctx_ptr as *mut RustCryptoContext) };

    let key = if key_len_usize > 0 {
        unsafe { slice::from_raw_parts(key_ptr, key_len_usize) }
    } else {
        &[]
    };
    let iv = if iv_len_usize > 0 {
        unsafe { slice::from_raw_parts(iv_ptr, iv_len_usize) }
    } else {
        &[]
    };
    let input = if !input_data_ptr.is_null() && input_data_length > 0 {
        let Ok(in_len) = usize::try_from(input_data_length) else {
            return false;
        };
        unsafe { slice::from_raw_parts(input_data_ptr, in_len) }
    } else {
        &[]
    };

    let out_len_ptr = unsafe { &mut *output_data_length_ptr };
    let Ok(out_cap) = usize::try_from(*out_len_ptr) else {
        return false;
    };
    let output = unsafe { slice::from_raw_parts_mut(output_data_ptr, out_cap) };

    if !ctx.initialized {
        ctx.algorithm = algorithm;
        ctx.key = key.to_vec();
        ctx.initialized = true;
        ctx.is_encrypt = true;
    }
    if !iv.is_empty() {
        ctx.iv = iv.to_vec();
    }

    if algorithm == ALGORITHM_AES_GCM {
        if key_length != 16 {
            return false;
        } // Sólo AES-128
        let iv_len = ctx.iv.len();
        let ciphertext = if iv_len == 12 {
            let cipher = match Aes128Gcm::new_from_slice(&ctx.key) {
                Ok(c) => c,
                Err(_) => return false,
            };
            let nonce = Nonce::<U12>::from_slice(&ctx.iv);
            match cipher.encrypt(
                nonce,
                Payload {
                    msg: input,
                    aad: &[],
                },
            ) {
                Ok(ct) => ct,
                Err(_) => return false,
            }
        } else if iv_len == 16 {
            type Aes128Gcm16 = aes_gcm::AesGcm<aes::Aes128, U16>;
            let cipher = match Aes128Gcm16::new_from_slice(&ctx.key) {
                Ok(c) => c,
                Err(_) => return false,
            };
            let nonce = Nonce::<U16>::from_slice(&ctx.iv);
            match cipher.encrypt(
                nonce,
                Payload {
                    msg: input,
                    aad: &[],
                },
            ) {
                Ok(ct) => ct,
                Err(_) => return false,
            }
        } else {
            return false;
        };

        // ciphertext = [datos encriptados] + [tag de 16 bytes]
        let tag_len = tag_len_usize;
        if ciphertext.len() < tag_len {
            return false;
        }
        let enc_len = ciphertext.len() - tag_len;
        if enc_len > output.len() {
            return false;
        }

        output[..enc_len].copy_from_slice(&ciphertext[..enc_len]);
        if !tag_ptr.is_null() && tag_len > 0 {
            let tag = unsafe { slice::from_raw_parts_mut(tag_ptr, tag_len) };
            tag.copy_from_slice(&ciphertext[enc_len..]);
        }
        *out_len_ptr = i32::try_from(enc_len).unwrap_or(0);
        return true;
    } else if algorithm == ALGORITHM_AES_CBC {
        // En AES-CBC moonlight provee el buffer input modificado o requiere PKCS7
        let mut data = input.to_vec();

        if (flags & CIPHER_FLAG_PAD_TO_BLOCK_SIZE) != 0 {
            let block_size = 16;
            let pad_len = block_size - (data.len() % block_size);
            data.extend(std::iter::repeat_n(pad_len as u8, pad_len));
        }

        let cipher = match Aes128CbcEnc::new_from_slices(&ctx.key, &ctx.iv) {
            Ok(c) => c,
            Err(_) => return false,
        };

        let mut out_blocks = data.clone();
        if cipher
            .encrypt_padded_mut::<aes::cipher::block_padding::NoPadding>(
                &mut out_blocks,
                data.len(),
            )
            .is_err()
        {
            return false;
        }

        if out_blocks.len() > output.len() {
            return false;
        }
        output[..out_blocks.len()].copy_from_slice(&out_blocks);
        *out_len_ptr = i32::try_from(out_blocks.len()).unwrap_or(0);
        return true;
    }

    false
}

#[no_mangle]
pub extern "C" fn PltDecryptMessage(
    ctx_ptr: *mut c_void,
    algorithm: i32,
    _flags: i32,
    key_ptr: *const u8,
    key_length: i32,
    iv_ptr: *const u8,
    iv_length: i32,
    tag_ptr: *mut u8,
    tag_length: i32,
    input_data_ptr: *const u8,
    input_data_length: i32,
    output_data_ptr: *mut u8,
    output_data_length_ptr: *mut i32,
) -> bool {
    if ctx_ptr.is_null() || output_data_ptr.is_null() || output_data_length_ptr.is_null() {
        return false;
    }

    let Ok(key_len_usize) = usize::try_from(key_length) else {
        return false;
    };
    let Ok(iv_len_usize) = usize::try_from(iv_length) else {
        return false;
    };
    if tag_length < 0
        || (key_len_usize > 0 && key_ptr.is_null())
        || (iv_len_usize > 0 && iv_ptr.is_null())
    {
        return false;
    }

    let ctx = unsafe { &mut *(ctx_ptr as *mut RustCryptoContext) };

    let key = if key_len_usize > 0 {
        unsafe { slice::from_raw_parts(key_ptr, key_len_usize) }
    } else {
        &[]
    };
    let iv = if iv_len_usize > 0 {
        unsafe { slice::from_raw_parts(iv_ptr, iv_len_usize) }
    } else {
        &[]
    };
    let input = if !input_data_ptr.is_null() && input_data_length > 0 {
        let Ok(in_len) = usize::try_from(input_data_length) else {
            return false;
        };
        unsafe { slice::from_raw_parts(input_data_ptr, in_len) }
    } else {
        &[]
    };

    let out_len_ptr = unsafe { &mut *output_data_length_ptr };
    let Ok(out_cap) = usize::try_from(*out_len_ptr) else {
        return false;
    };
    let output = unsafe { slice::from_raw_parts_mut(output_data_ptr, out_cap) };

    if !ctx.initialized {
        ctx.algorithm = algorithm;
        ctx.key = key.to_vec();
        ctx.initialized = true;
        ctx.is_encrypt = false;
    }
    if !iv.is_empty() {
        ctx.iv = iv.to_vec();
    }

    if algorithm == ALGORITHM_AES_GCM {
        let iv_len = ctx.iv.len();
        let mut payload_data = input.to_vec();
        let tag = if !tag_ptr.is_null() && tag_length > 0 {
            unsafe { slice::from_raw_parts(tag_ptr, tag_length as usize) }
        } else {
            &[]
        };
        payload_data.extend_from_slice(tag);

        let plaintext = if iv_len == 12 {
            let cipher = match Aes128Gcm::new_from_slice(&ctx.key) {
                Ok(c) => c,
                Err(e) => {
                    log::error!("PltDecryptMessage GCM-12: failed to create cipher: {:?}", e);
                    return false;
                }
            };
            let nonce = Nonce::<U12>::from_slice(&ctx.iv);
            match cipher.decrypt(
                nonce,
                Payload {
                    msg: &payload_data,
                    aad: &[],
                },
            ) {
                Ok(pt) => pt,
                Err(e) => {
                    log::error!(
                        "PltDecryptMessage GCM-12: decryption failed. key_len={}, iv_len={}, input_len={}, tag_len={}, err={:?}",
                        ctx.key.len(),
                        ctx.iv.len(),
                        input.len(),
                        tag.len(),
                        e
                    );
                    return false;
                }
            }
        } else if iv_len == 16 {
            type Aes128Gcm16 = aes_gcm::AesGcm<aes::Aes128, U16>;
            let cipher = match Aes128Gcm16::new_from_slice(&ctx.key) {
                Ok(c) => c,
                Err(e) => {
                    log::error!("PltDecryptMessage GCM-16: failed to create cipher: {:?}", e);
                    return false;
                }
            };
            let nonce = Nonce::<U16>::from_slice(&ctx.iv);
            match cipher.decrypt(
                nonce,
                Payload {
                    msg: &payload_data,
                    aad: &[],
                },
            ) {
                Ok(pt) => pt,
                Err(e) => {
                    log::error!(
                        "PltDecryptMessage GCM-16: decryption failed. key_len={}, iv_len={}, input_len={}, tag_len={}, err={:?}",
                        ctx.key.len(),
                        ctx.iv.len(),
                        input.len(),
                        tag.len(),
                        e
                    );
                    return false;
                }
            }
        } else {
            log::error!("PltDecryptMessage GCM: invalid IV length: {}", iv_len);
            return false;
        };

        if plaintext.len() > output.len() {
            return false;
        }
        output[..plaintext.len()].copy_from_slice(&plaintext);
        *out_len_ptr = i32::try_from(plaintext.len()).unwrap_or(0);
        return true;
    } else if algorithm == ALGORITHM_AES_CBC {
        let cipher = match Aes128CbcDec::new_from_slices(&ctx.key, &ctx.iv) {
            Ok(c) => c,
            Err(e) => {
                log::error!("PltDecryptMessage CBC: failed to create cipher: {:?}", e);
                return false;
            }
        };

        let mut out_blocks = input.to_vec();
        if cipher
            .decrypt_padded_mut::<aes::cipher::block_padding::NoPadding>(&mut out_blocks)
            .is_err()
        {
            log::error!(
                "PltDecryptMessage CBC: decryption failed. key_len={}, iv_len={}, input_len={}",
                ctx.key.len(),
                ctx.iv.len(),
                input.len()
            );
            return false;
        }

        if out_blocks.len() > output.len() {
            return false;
        }
        output[..out_blocks.len()].copy_from_slice(&out_blocks);
        *out_len_ptr = i32::try_from(out_blocks.len()).unwrap_or(0);
        return true;
    }

    log::error!("PltDecryptMessage: unknown algorithm: {}", algorithm);
    false
}
