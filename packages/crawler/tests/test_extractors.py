"""Unit tests for individual hoster extractors."""

import unittest
from unittest.mock import MagicMock

from crawler.extractors.akirabox import AkiraBoxExtractor
from crawler.extractors.base import ExtractionContext
from crawler.extractors.datanodes import DataNodesExtractor
from crawler.extractors.filekeeper import FileKeeperExtractor
from crawler.extractors.generic import GenericExtractor
from crawler.extractors.rootz import RootzExtractor
from crawler.extractors.vikingfile import VikingFileExtractor


class TestExtractors(unittest.TestCase):
    def test_vikingfile_matches(self):
        ext = VikingFileExtractor()
        self.assertTrue(ext.matches("https://vikingfile.com/f/abc123xyz"))
        self.assertTrue(ext.matches("https://sub.vikingfile.com/api/get-server"))
        self.assertFalse(ext.matches("https://example.com/file"))

    def test_vikingfile_on_response(self):
        ext = VikingFileExtractor()
        context = ExtractionContext(target_url="https://vikingfile.com/f/abc")

        # Mock API response with url
        resp1 = MagicMock()
        resp1.url = "https://vikingfile.com/api/get-server"
        resp1.text.return_value = '{"url": "https://storage.vikingfile.com/direct.zip"}'
        ext.on_response(resp1, context)
        self.assertEqual(context.captured_download_url, "https://storage.vikingfile.com/direct.zip")

        # Mock API response with server and hash
        context.captured_download_url = None
        resp2 = MagicMock()
        resp2.url = "https://vikingfile.com/api/get-server"
        resp2.text.return_value = '{"server": "https://srv1.vikingfile.com", "hash": "999888"}'
        ext.on_response(resp2, context)
        self.assertEqual(context.captured_download_url, "https://srv1.vikingfile.com/f/999888")

    def test_filekeeper_matches(self):
        ext = FileKeeperExtractor()
        self.assertTrue(ext.matches("https://filekeeper.net/view/123"))
        self.assertTrue(ext.matches("https://filekeeper.net/api/file/abc"))
        self.assertTrue(ext.requires_browser)
        self.assertFalse(ext.matches("https://vikingfile.com/f/abc"))

    def test_filekeeper_on_response(self):
        ext = FileKeeperExtractor()
        context = ExtractionContext(target_url="https://filekeeper.net/view/123")

        resp = MagicMock()
        resp.url = "https://filekeeper.net/api/file/123"
        resp.text.return_value = '{"data": {"downloadUrl": "https://cdn.filekeeper.net/dl/file.rar"}}'
        ext.on_response(resp, context)
        self.assertEqual(context.captured_download_url, "https://cdn.filekeeper.net/dl/file.rar")

    def test_rootz_matches(self):
        ext = RootzExtractor()
        self.assertTrue(ext.matches("https://rootz.so/d/xyz"))
        self.assertTrue(ext.matches("https://www.rootz.so/d/2KssK0"))
        self.assertTrue(ext.matches("https://rootz.so/file/abcdef123"))
        self.assertFalse(ext.matches("https://google.com"))
        self.assertFalse(ext.matches("https://example.com/rootz"))

    def test_rootz_extract_helpers(self):
        self.assertEqual(RootzExtractor.extract_short_id("https://rootz.so/d/2KssK0"), "2KssK0")
        self.assertEqual(RootzExtractor.extract_short_id("https://www.rootz.so/file/uuid-1234"), "uuid-1234")
        html_chunk = r'5:[null,{"shortId":"2KssK0","pageToken":"token_abc123_xyz"}]'
        self.assertEqual(RootzExtractor.extract_page_token(html_chunk), "token_abc123_xyz")

    def test_rootz_extract_from_content_fast_fetch(self):
        ext = RootzExtractor()
        context = ExtractionContext(target_url="https://rootz.so/d/2KssK0")
        html = r'5:[{"shortId":"2KssK0","pageToken":"tok123"}]'

        # Mock API responses
        mock_meta = {
            "fileName": "Game.zip",
            "fileId": "uuid-999",
            "status": "active",
            "downloadAllowed": True,
            "passwordProtected": False,
        }
        with unittest.mock.patch.object(ext, "_http_get_json", return_value=mock_meta):
            with unittest.mock.patch.object(
                ext,
                "_resolve_proxy_redirect",
                return_value="https://cdn.alcyone.so/download/Game.zip",
            ):
                result = ext.extract_from_content(html, context)
                self.assertEqual(result, "https://cdn.alcyone.so/download/Game.zip")
                self.assertEqual(context.captured_download_url, "https://cdn.alcyone.so/download/Game.zip")
                self.assertEqual(context.metadata.get("fileName"), "Game.zip")

    def test_rootz_extract_from_content_deleted(self):
        ext = RootzExtractor()
        context = ExtractionContext(target_url="https://rootz.so/d/2KssK0")
        html = r'5:[{"shortId":"2KssK0","pageToken":"tok123"}]'

        mock_meta = {
            "fileName": "Game.zip",
            "status": "deleted",
            "downloadAllowed": False,
        }
        with unittest.mock.patch.object(ext, "_http_get_json", return_value=mock_meta):
            result = ext.extract_from_content(html, context)
            self.assertIsNone(result)

    def test_rootz_on_response(self):
        ext = RootzExtractor()
        context = ExtractionContext(target_url="https://rootz.so/d/2KssK0")

        # 1. CDN URL directly
        resp_cdn = MagicMock()
        resp_cdn.url = "https://bucket.alcyone.so/files/game.zip?token=xyz"
        ext.on_response(resp_cdn, context)
        self.assertEqual(context.captured_download_url, "https://bucket.alcyone.so/files/game.zip?token=xyz")

        # 2. Proxy-download location header
        context.captured_download_url = None
        resp_proxy = MagicMock()
        resp_proxy.url = "https://rootz.so/api/files/proxy-download/2KssK0"
        resp_proxy.headers = {"location": "https://pub.cloudflarestorage.com/download/game.zip"}
        ext.on_response(resp_proxy, context)
        self.assertEqual(
            context.captured_download_url,
            "https://pub.cloudflarestorage.com/download/game.zip",
        )

    def test_rootz_on_download(self):
        ext = RootzExtractor()
        context = ExtractionContext(target_url="https://rootz.so/d/2KssK0")

        download = MagicMock()
        download.url = "https://cdn.alcyone.so/files/game.zip"
        ext.on_download(download, context)
        self.assertEqual(context.captured_download_url, "https://cdn.alcyone.so/files/game.zip")
        download.cancel.assert_called_once()

    def test_datanodes_matches(self):
        from crawler.extractors.datanodes import DataNodesExtractor
        ext = DataNodesExtractor()
        self.assertTrue(ext.matches("https://datanodes.to/rpmce0vlrxy1"))
        self.assertTrue(ext.matches("https://datanodes.to/download"))
        self.assertTrue(ext.requires_browser)
        self.assertEqual(ext.browser_timeout_ms, 60000)
        self.assertFalse(ext.matches("https://google.com"))

    def test_datanodes_on_response(self):
        from crawler.extractors.datanodes import DataNodesExtractor
        ext = DataNodesExtractor()
        context = ExtractionContext(target_url="https://datanodes.to/rpmce0vlrxy1")

        resp = MagicMock()
        resp.url = "https://tunnel5.dlproxy.uk/download/abc123xyz"
        resp.headers = {"content-disposition": "attachment; filename=game.zip"}
        ext.on_response(resp, context)
        self.assertEqual(context.captured_download_url, "https://tunnel5.dlproxy.uk/download/abc123xyz")

    def test_datanodes_on_download(self):
        from crawler.extractors.datanodes import DataNodesExtractor
        ext = DataNodesExtractor()
        context = ExtractionContext(target_url="https://datanodes.to/rpmce0vlrxy1")

        download = MagicMock()
        download.url = "https://tunnel5.dlproxy.uk/download/game.zip"
        ext.on_download(download, context)
        self.assertEqual(context.captured_download_url, "https://tunnel5.dlproxy.uk/download/game.zip")
        download.cancel.assert_called_once()

    def test_datanodes_on_response_json(self):
        from crawler.extractors.datanodes import DataNodesExtractor
        ext = DataNodesExtractor()
        context = ExtractionContext(target_url="https://datanodes.to/rpmce0vlrxy1")

        resp = MagicMock()
        resp.url = "https://datanodes.to/download"
        resp.headers = {"content-type": "application/json"}
        resp.text.return_value = '{"url": "https%3A%2F%2Ftunnel5.dlproxy.uk%2Fdownload%2Fabc123xyz"}'
        ext.on_response(resp, context)
        self.assertEqual(context.captured_download_url, "https://tunnel5.dlproxy.uk/download/abc123xyz")

    def test_gofile_matches(self):
        from crawler.extractors.gofile import GofileExtractor
        ext = GofileExtractor()
        self.assertTrue(ext.matches("https://gofile.io/d/1hEOBZ"))
        self.assertTrue(ext.requires_browser)
        self.assertFalse(ext.matches("https://google.com"))

    def test_gofile_on_response(self):
        from crawler.extractors.gofile import GofileExtractor
        ext = GofileExtractor()
        context = ExtractionContext(target_url="https://gofile.io/d/1hEOBZ")

        resp = MagicMock()
        resp.url = "https://store-na-phx-3.gofile.io/download/web/82f39d2b/GOW.zip"
        ext.on_response(resp, context)
        self.assertEqual(context.captured_download_url, "https://store-na-phx-3.gofile.io/download/web/82f39d2b/GOW.zip")

    def test_buzzheavier_matches(self):
        from crawler.extractors.buzzheavier import BuzzheavierExtractor
        ext = BuzzheavierExtractor()
        self.assertTrue(ext.matches("https://buzzheavier.com/s062m8hwy33u"))
        self.assertTrue(ext.matches("https://bzzhr.co/abc123xyz"))
        self.assertTrue(ext.matches("https://bzzhr.to/test"))
        self.assertTrue(ext.matches("https://fuckingfast.net/file/123"))
        self.assertTrue(ext.matches("https://dd.buzzheavier.com/f/GKu-CQfhIAA="))
        self.assertFalse(ext.matches("https://google.com"))
        self.assertFalse(ext.matches("https://example.com/buzzheavier"))

    def test_buzzheavier_on_response(self):
        from crawler.extractors.buzzheavier import BuzzheavierExtractor
        ext = BuzzheavierExtractor()
        context = ExtractionContext(target_url="https://buzzheavier.com/s062m8hwy33u")

        # 1. Via hx-redirect header
        resp1 = MagicMock()
        resp1.url = "https://buzzheavier.com/s062m8hwy33u/download"
        resp1.headers = {"hx-redirect": "/dl/token123_abc"}
        ext.on_response(resp1, context)
        self.assertEqual(context.captured_download_url, "https://buzzheavier.com/dl/token123_abc")

        # 2. Via Location header
        context.captured_download_url = None
        resp2 = MagicMock()
        resp2.url = "https://buzzheavier.com/s062m8hwy33u/download"
        resp2.headers = {"location": "https://cdn.buzzheavier.com/files/game.rar"}
        ext.on_response(resp2, context)
        self.assertEqual(context.captured_download_url, "https://cdn.buzzheavier.com/files/game.rar")

        # 3. Via direct /dl/ url
        context.captured_download_url = None
        resp3 = MagicMock()
        resp3.url = "https://buzzheavier.com/dl/token123_abc"
        resp3.headers = {}
        ext.on_response(resp3, context)
        self.assertEqual(context.captured_download_url, "https://buzzheavier.com/dl/token123_abc")

    def test_buzzheavier_on_download(self):
        from crawler.extractors.buzzheavier import BuzzheavierExtractor
        ext = BuzzheavierExtractor()
        context = ExtractionContext(target_url="https://buzzheavier.com/s062m8hwy33u")

        download = MagicMock()
        download.url = "https://buzzheavier.com/dl/direct_download.zip"
        ext.on_download(download, context)
        self.assertEqual(context.captured_download_url, "https://buzzheavier.com/dl/direct_download.zip")
        download.cancel.assert_called_once()

    def test_buzzheavier_extract_from_content(self):
        from crawler.extractors.buzzheavier import BuzzheavierExtractor
        ext = BuzzheavierExtractor()
        context = ExtractionContext(target_url="https://buzzheavier.com/s062m8hwy33u")

        html = '<button class="download-btn" hx-get="/s062m8hwy33u/download">Download</button>'
        with unittest.mock.patch.object(
            ext,
            "_resolve_htmx_redirect",
            return_value="https://buzzheavier.com/dl/final_token",
        ):
            result = ext.extract_from_content(html, context)
            self.assertEqual(result, "https://buzzheavier.com/dl/final_token")
            self.assertEqual(context.captured_download_url, "https://buzzheavier.com/dl/final_token")

    def test_onefichier_matches(self):
        from crawler.extractors.onefichier import OneFichierExtractor
        ext = OneFichierExtractor()
        self.assertTrue(ext.matches("https://1fichier.com/?041pxek1ck5xeedsv2a2"))
        self.assertTrue(ext.matches("https://dl4free.com/?abc123xyz"))
        self.assertTrue(ext.matches("https://desfichiers.com/?test"))
        self.assertFalse(ext.matches("https://google.com"))
        self.assertFalse(ext.matches("https://example.com/1fichier"))

    def test_onefichier_on_response(self):
        from crawler.extractors.onefichier import OneFichierExtractor
        ext = OneFichierExtractor()
        context = ExtractionContext(target_url="https://1fichier.com/?041pxek1ck5xeedsv2a2")

        # 1. Direct storage URL (a-1.1fichier.com)
        resp1 = MagicMock()
        resp1.url = "https://a-5.1fichier.com/c12345678"
        resp1.headers = {}
        ext.on_response(resp1, context)
        self.assertEqual(context.captured_download_url, "https://a-5.1fichier.com/c12345678")

        # 2. Location header pointing to storage
        context.captured_download_url = None
        resp2 = MagicMock()
        resp2.url = "https://1fichier.com/?041pxek1ck5xeedsv2a2"
        resp2.headers = {"location": "https://a-10.1fichier.com/c87654321"}
        ext.on_response(resp2, context)
        self.assertEqual(context.captured_download_url, "https://a-10.1fichier.com/c87654321")

    def test_onefichier_on_download(self):
        from crawler.extractors.onefichier import OneFichierExtractor
        ext = OneFichierExtractor()
        context = ExtractionContext(target_url="https://1fichier.com/?041pxek1ck5xeedsv2a2")

        download = MagicMock()
        download.url = "https://a-5.1fichier.com/c12345678"
        ext.on_download(download, context)
        self.assertEqual(context.captured_download_url, "https://a-5.1fichier.com/c12345678")
        download.cancel.assert_called_once()

    def test_onefichier_extract_from_content_rate_limited(self):
        from crawler.extractors.onefichier import OneFichierExtractor
        ext = OneFichierExtractor()
        context = ExtractionContext(target_url="https://1fichier.com/?041pxek1ck5xeedsv2a2")

        html = '<div class="ct_warn">You must wait 59 minutes before downloading another file</div>'
        result = ext.extract_from_content(html, context)
        self.assertIsNone(result)
        self.assertIsNone(context.captured_download_url)

    def test_onefichier_extract_from_content_fast_fetch(self):
        from crawler.extractors.onefichier import OneFichierExtractor
        ext = OneFichierExtractor()
        context = ExtractionContext(target_url="https://1fichier.com/?041pxek1ck5xeedsv2a2")

        initial_html = """
        <span style="font-weight:bold">OUTRIDERS-SteamRIP.com.rar</span>
        <td>44.42 GB</td>
        <input type="submit" value="Start download">
        """
        post_response_html = """
        <a class="ok btn-general btn-orange" href="https://a-2.1fichier.com/c999888777">Click here to download</a>
        """

        mock_resp = MagicMock()
        mock_resp.read.return_value = post_response_html.encode("utf-8")
        mock_resp.__enter__.return_value = mock_resp

        with unittest.mock.patch("urllib.request.urlopen", return_value=mock_resp):
            result = ext.extract_from_content(initial_html, context)
            self.assertEqual(result, "https://a-2.1fichier.com/c999888777")
            self.assertEqual(context.captured_download_url, "https://a-2.1fichier.com/c999888777")
            self.assertEqual(context.metadata.get("fileName"), "OUTRIDERS-SteamRIP.com.rar")

    def test_akirabox_matches(self):
        ext = AkiraBoxExtractor()
        self.assertTrue(ext.matches("https://akirabox.to/BnkmWv0oYGR0/file"))
        self.assertTrue(ext.matches("https://akirabox.com/file/123"))
        self.assertTrue(ext.matches("https://eeur1.akirabox.com/uploads/users/abc/file.zip"))
        self.assertFalse(ext.matches("https://vikingfile.com/f/abc"))
        self.assertTrue(ext.requires_browser)

    def test_akirabox_on_response(self):
        ext = AkiraBoxExtractor()
        context = ExtractionContext(target_url="https://akirabox.to/BnkmWv0oYGR0/file")

        # Test direct CDN response url
        resp1 = MagicMock()
        resp1.url = "https://eeur1.akirabox.com/uploads/users/v1RgzRVvzbpB/game.zip"
        resp1.headers = {}
        resp1.status = 200
        ext.on_response(resp1, context)
        self.assertEqual(context.captured_download_url, "https://eeur1.akirabox.com/uploads/users/v1RgzRVvzbpB/game.zip")

        # Test 302 redirect location
        context.captured_download_url = None
        resp2 = MagicMock()
        resp2.url = "https://akirabox.to/download/token123/game.zip"
        resp2.status = 302
        resp2.headers = {"location": "https://eeur1.akirabox.com/uploads/users/v1RgzRVvzbpB/game.zip?access=999"}
        ext.on_response(resp2, context)
        self.assertEqual(context.captured_download_url, "https://eeur1.akirabox.com/uploads/users/v1RgzRVvzbpB/game.zip?access=999")

    def test_akirabox_extract_from_content(self):
        ext = AkiraBoxExtractor()
        context = ExtractionContext(target_url="https://akirabox.to/BnkmWv0oYGR0/file")
        sample_html = (
            '<div>'
            '<a href="https://akirabox.to/download/payload123/game.zip?expiration=123&amp;signature=456" '
            'id="download-button" class="btn btn-secondary">Download</a>'
            '</div>'
        )
        res = ext.extract_from_content(sample_html, context)
        self.assertEqual(res, "https://akirabox.to/download/payload123/game.zip?expiration=123&signature=456")
        self.assertEqual(context.captured_download_url, "https://akirabox.to/download/payload123/game.zip?expiration=123&signature=456")

    def test_datanodes_ignores_static_webmanifest_and_captures_real_download(self):
        ext = DataNodesExtractor()
        context = ExtractionContext(target_url="https://datanodes.to/ozoek8861fxx")

        # Static webmanifest served as application/octet-stream must be ignored
        resp_manifest = MagicMock()
        resp_manifest.url = "https://datanodes.to/images/favicon/site.webmanifest?v=2"
        resp_manifest.headers = {"content-type": "application/octet-stream"}
        ext.on_response(resp_manifest, context)
        self.assertIsNone(context.captured_download_url)

        # Real JSON download2 response must be captured
        resp_json = MagicMock()
        resp_json.url = "https://datanodes.to/download"
        resp_json.headers = {"content-type": "application/json"}
        resp_json.text.return_value = '{"url": "https://cdn1.datanodes.to/d/abc123/Game.rar"}'
        ext.on_response(resp_json, context)
        self.assertEqual(context.captured_download_url, "https://cdn1.datanodes.to/d/abc123/Game.rar")

        # Real binary response with octet-stream must be captured
        context.captured_download_url = None
        resp_bin = MagicMock()
        resp_bin.url = "https://cdn1.datanodes.to/d/abc123/Game.rar"
        resp_bin.headers = {"content-type": "application/octet-stream"}
        ext.on_response(resp_bin, context)
        self.assertEqual(context.captured_download_url, "https://cdn1.datanodes.to/d/abc123/Game.rar")

    def test_generic_matches_anything(self):
        ext = GenericExtractor()
        self.assertTrue(ext.matches("https://anyrandomhost.org/download"))


if __name__ == "__main__":
    unittest.main()
