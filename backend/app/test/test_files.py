"""File upload, download, and validation tests."""

import io
import zipfile

import pytest

from app.config import settings

PDF = b"%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n"
PNG = b"\x89PNG\r\n\x1a\n" + b"png payload"
JPEG = b"\xff\xd8\xff\xe0" + b"jpeg payload"


@pytest.fixture
def upload_dir(tmp_path, monkeypatch):
    path = tmp_path / "uploads"
    path.mkdir(parents=True, exist_ok=True)
    monkeypatch.setattr(settings, "UPLOAD_DIR", path)
    return path


async def _campaign_id(admin_client) -> str:
    client = await admin_client.post("/api/clients", json={
        "name": "Files Client",
        "contact_email": "files@test.com",
    })
    assert client.status_code == 201
    campaign = await admin_client.post("/api/campaigns", json={
        "name": "Files Campaign",
        "client_id": client.json()["id"],
    })
    assert campaign.status_code == 201
    return campaign.json()["id"]


async def _upload(admin_client, campaign_id, filename="brief.pdf", content=PDF):
    return await admin_client.post(
        "/api/files",
        files={"file": (filename, content, "application/octet-stream")},
        data={"entity_type": "campaign", "entity_id": campaign_id},
    )


def _docx_bytes() -> bytes:
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        archive.writestr("[Content_Types].xml", "<Types/>")
        archive.writestr("word/document.xml", "<document/>")
    return buffer.getvalue()


class TestFileUpload:
    async def test_upload_and_download_pdf(self, admin_client, upload_dir):
        campaign_id = await _campaign_id(admin_client)
        response = await _upload(admin_client, campaign_id)

        assert response.status_code == 201
        data = response.json()
        assert data["filename"] == "brief.pdf"
        assert data["content_type"] == "application/pdf"
        assert data["size"] == len(PDF)
        assert data["entity_type"] == "campaign"
        assert data["entity_id"] == campaign_id
        assert data["uploaded_by"]
        assert data["download_url"] == f"/api/files/{data['id']}"
        assert len(list(upload_dir.iterdir())) == 1

        download = await admin_client.get(data["download_url"])
        assert download.status_code == 200
        assert download.content == PDF
        assert download.headers["content-type"] == "application/pdf"
        assert "brief.pdf" in download.headers["content-disposition"]

    async def test_list_campaign_files(self, admin_client, upload_dir):
        campaign_id = await _campaign_id(admin_client)
        assert (await _upload(admin_client, campaign_id, "one.pdf")).status_code == 201
        assert (await _upload(admin_client, campaign_id, "two.pdf")).status_code == 201

        response = await admin_client.get(f"/api/campaigns/{campaign_id}/files")
        assert response.status_code == 200
        files = response.json()
        assert len(files) == 2
        assert {item["filename"] for item in files} == {"one.pdf", "two.pdf"}
        assert all(item["download_url"].startswith("/api/files/") for item in files)

    async def test_campaign_files_requires_existing_campaign(self, admin_client):
        response = await admin_client.get("/api/campaigns/does-not-exist/files")
        assert response.status_code == 404

    async def test_delete_file_removes_record_and_disk(self, admin_client, upload_dir):
        campaign_id = await _campaign_id(admin_client)
        uploaded = (await _upload(admin_client, campaign_id)).json()

        deleted = await admin_client.delete(f"/api/files/{uploaded['id']}")
        assert deleted.status_code == 204
        assert list(upload_dir.iterdir()) == []

        missing = await admin_client.get(f"/api/files/{uploaded['id']}")
        assert missing.status_code == 404


class TestFileValidation:
    async def test_rejects_content_that_does_not_match_extension(self, admin_client, upload_dir):
        campaign_id = await _campaign_id(admin_client)
        response = await _upload(admin_client, campaign_id, "malware.pdf", b"<script>alert(1)</script>")
        assert response.status_code == 400
        assert "does not match" in response.json()["detail"]
        assert list(upload_dir.iterdir()) == []

    async def test_rejects_unsupported_extension(self, admin_client, upload_dir):
        campaign_id = await _campaign_id(admin_client)
        response = await _upload(admin_client, campaign_id, "script.exe", PDF)
        assert response.status_code == 400
        assert "Unsupported file type" in response.json()["detail"]

    async def test_rejects_empty_file(self, admin_client, upload_dir):
        campaign_id = await _campaign_id(admin_client)
        response = await _upload(admin_client, campaign_id, "empty.pdf", b"")
        assert response.status_code == 400
        assert response.json()["detail"] == "File is empty"

    async def test_rejects_oversized_file(self, admin_client, upload_dir, monkeypatch):
        monkeypatch.setattr(settings, "MAX_UPLOAD_SIZE", 16)
        campaign_id = await _campaign_id(admin_client)
        response = await _upload(admin_client, campaign_id)
        assert response.status_code == 413
        assert "byte limit" in response.json()["detail"]

    async def test_sanitizes_filename_and_prevents_traversal(self, admin_client, upload_dir):
        campaign_id = await _campaign_id(admin_client)
        response = await _upload(admin_client, campaign_id, "../../brief.pdf")
        assert response.status_code == 201
        assert response.json()["filename"] == "brief.pdf"

        for path in upload_dir.iterdir():
            assert path.parent == upload_dir
            assert path.name.endswith(".pdf")

    async def test_validates_docx_zip_contents(self, admin_client, upload_dir):
        campaign_id = await _campaign_id(admin_client)
        valid = await _upload(admin_client, campaign_id, "brief.docx", _docx_bytes())
        assert valid.status_code == 201
        assert valid.json()["content_type"] == (
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        )

        invalid = await _upload(admin_client, campaign_id, "broken.docx", PDF)
        assert invalid.status_code == 400

    async def test_accepts_png_and_jpeg_signatures(self, admin_client, upload_dir):
        campaign_id = await _campaign_id(admin_client)
        png = await _upload(admin_client, campaign_id, "image.png", PNG)
        jpeg = await _upload(admin_client, campaign_id, "image.jpg", JPEG)
        assert png.status_code == 201
        assert png.json()["content_type"] == "image/png"
        assert jpeg.status_code == 201
        assert jpeg.json()["content_type"] == "image/jpeg"


class TestFilePermissions:
    async def test_upload_requires_authentication(self, client):
        response = await client.post(
            "/api/files",
            files={"file": ("brief.pdf", PDF, "application/pdf")},
            data={"entity_type": "campaign", "entity_id": "any-id"},
        )
        assert response.status_code == 401

    async def test_buyer_cannot_upload_or_delete(self, buyer_client):
        upload = await buyer_client.post(
            "/api/files",
            files={"file": ("brief.pdf", PDF, "application/pdf")},
            data={"entity_type": "campaign", "entity_id": "any-id"},
        )
        delete = await buyer_client.delete("/api/files/any-id")
        assert upload.status_code == 403
        assert delete.status_code == 403

    async def test_creator_can_upload(self, creator_client, upload_dir):
        response = await creator_client.post(
            "/api/files",
            files={"file": ("brief.pdf", PDF, "application/pdf")},
            data={"entity_type": "campaign", "entity_id": "not-a-real-campaign"},
        )
        # Creator has upload permission; the missing campaign is checked after auth.
        assert response.status_code == 404

    async def test_upload_rate_limited(self, admin_client, upload_dir):
        campaign_id = await _campaign_id(admin_client)
        for index in range(10):
            response = await _upload(admin_client, campaign_id, f"file-{index}.pdf")
            assert response.status_code == 201

        response = await _upload(admin_client, campaign_id, "too-many.pdf")
        assert response.status_code == 429
        assert response.headers["retry-after"] == "60"

    async def test_upload_rejects_unknown_entity_type(self, admin_client, upload_dir):
        response = await admin_client.post(
            "/api/files",
            files={"file": ("brief.pdf", PDF, "application/pdf")},
            data={"entity_type": "user", "entity_id": "any-id"},
        )
        assert response.status_code == 400
        assert "Unsupported entity type" in response.json()["detail"]

    async def test_missing_file_returns_404(self, admin_client):
        assert (await admin_client.get("/api/files/does-not-exist")).status_code == 404
        assert (await admin_client.delete("/api/files/does-not-exist")).status_code == 404
