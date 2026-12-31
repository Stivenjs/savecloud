use rustls::client::danger::{HandshakeSignatureValid, ServerCertVerified, ServerCertVerifier};
use rustls::client::ResolvesClientCert;
use rustls::pki_types::{CertificateDer, ServerName, UnixTime};
use rustls::sign::CertifiedKey;
use rustls::SignatureScheme;
use sha2::{Digest, Sha256};
use std::sync::Arc;

/// Verificador TLS para Sunshine Host:
/// - Valida siempre las firmas criptográficas reales del handshake TLS 1.2/1.3.
/// - Cuando el host anuncia la huella SHA-256 del certificado de Sunshine vía `/streaming/pair`,
///   exige coincidencia exacta en tiempo constante (certificate pinning).
#[derive(Debug)]
pub struct SunshineCertificateVerifier {
    expected_sha256: Option<Vec<u8>>,
    algorithms: rustls::crypto::WebPkiSupportedAlgorithms,
}

impl SunshineCertificateVerifier {
    pub fn new(expected_sha256: Option<Vec<u8>>) -> Self {
        let algorithms =
            rustls::crypto::aws_lc_rs::default_provider().signature_verification_algorithms;
        Self {
            expected_sha256,
            algorithms,
        }
    }
}

impl ServerCertVerifier for SunshineCertificateVerifier {
    fn verify_server_cert(
        &self,
        end_entity: &CertificateDer<'_>,
        _intermediates: &[CertificateDer<'_>],
        _server_name: &ServerName<'_>,
        _ocsp_response: &[u8],
        _now: UnixTime,
    ) -> Result<ServerCertVerified, rustls::Error> {
        if let Some(expected) = &self.expected_sha256 {
            let actual = Sha256::digest(end_entity.as_ref());
            let matches = actual.len() == expected.len()
                && actual
                    .iter()
                    .zip(expected.iter())
                    .fold(0_u8, |diff, (a, b)| diff | (a ^ b))
                    == 0;
            if !matches {
                log::warn!(
                    "[TLS] Certificado de Sunshine rechazado: huella SHA-256 no coincide con la anunciada en /streaming/pair"
                );
                return Err(rustls::Error::InvalidCertificate(
                    rustls::CertificateError::UnknownIssuer,
                ));
            }
        }
        Ok(ServerCertVerified::assertion())
    }

    fn verify_tls12_signature(
        &self,
        message: &[u8],
        cert: &CertificateDer<'_>,
        dss: &rustls::DigitallySignedStruct,
    ) -> Result<HandshakeSignatureValid, rustls::Error> {
        rustls::crypto::verify_tls12_signature(message, cert, dss, &self.algorithms)
    }

    fn verify_tls13_signature(
        &self,
        message: &[u8],
        cert: &CertificateDer<'_>,
        dss: &rustls::DigitallySignedStruct,
    ) -> Result<HandshakeSignatureValid, rustls::Error> {
        rustls::crypto::verify_tls13_signature(message, cert, dss, &self.algorithms)
    }

    fn supported_verify_schemes(&self) -> Vec<SignatureScheme> {
        self.algorithms.supported_schemes()
    }
}

#[derive(Debug)]
pub struct AlwaysResolvesClientCert {
    pub certified_key: Arc<CertifiedKey>,
}

impl ResolvesClientCert for AlwaysResolvesClientCert {
    fn resolve(
        &self,
        _acceptable_issuers: &[&[u8]],
        _sigschemes: &[SignatureScheme],
    ) -> Option<Arc<CertifiedKey>> {
        let scheme = self.certified_key.key.choose_scheme(_sigschemes);
        log::info!("TLS: El esquema elegido por la key es: {:?}", scheme);
        if let Some(cert) = self.certified_key.cert.first() {
            log::info!(
                "TLS: Enviando certificado DER de tamaño: {} bytes",
                cert.as_ref().len()
            );
        }
        Some(self.certified_key.clone())
    }

    fn has_certs(&self) -> bool {
        true
    }
}
