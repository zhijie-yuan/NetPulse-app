import pytest
from fastapi.testclient import TestClient
from app.main import MAX_BYTES, analyze, create_app

HEADER = 'timestamp,location,latency,download_speed,upload_speed,packet_loss\n'
CSV = HEADER + '2026-09-01T10:00:00Z,London,20,100,40,0\n2026-09-01T11:00:00Z,London,40,200,60,2\n'


@pytest.fixture
def client(tmp_path):
    with TestClient(create_app(str(tmp_path / 'test.sqlite3'))) as client:
        yield client


def test_upload_summary_history_and_detail(client):
    response = client.post('/api/analyses', files={'file': ('network.csv', CSV)})
    assert response.status_code == 201
    data = response.json()
    assert data['row_count'] == 2
    for metric, expected in {'latency': (30, 20, 40), 'download_speed': (150, 100, 200),
                             'upload_speed': (50, 40, 60), 'packet_loss': (1, 0, 2)}.items():
        assert data['summary'][metric] == dict(zip(['average', 'minimum', 'maximum'], expected))
    assert client.get('/api/analyses').json()[0]['id'] == data['id']
    assert client.get(f"/api/analyses/{data['id']}").json() == data


@pytest.mark.parametrize('content', [
    '', 'timestamp,location\n2026-01-01,A\n', HEADER,
    HEADER + 'bad,A,1,2,3,4\n', HEADER + '2026-01-01,,1,2,3,4\n',
    HEADER + '2026-01-01,A,-1,2,3,4\n', HEADER + '2026-01-01,A,1,2,3,101\n',
    HEADER + '2026-01-01,A,inf,2,3,4\n', HEADER + '2026-01-01,A,no,2,3,4\n',
])
def test_invalid_upload_does_not_persist(client, content):
    assert client.post('/api/analyses', files={'file': ('bad.csv', content)}).status_code == 422
    assert client.get('/api/analyses').json() == []


def test_limits_and_missing(client):
    assert client.post('/api/analyses', files={'file': ('large.csv', b'x' * (MAX_BYTES + 1))}).status_code == 413
    assert client.post('/api/analyses').status_code == 422
    assert client.get('/api/analyses/999').status_code == 404
    assert client.get('/api/health').json() == {'status': 'ok'}


def test_persistence(tmp_path):
    path = str(tmp_path / 'persist.sqlite3')
    with TestClient(create_app(path)) as first:
        first.post('/api/analyses', files={'file': ('data.csv', CSV)})
    with TestClient(create_app(path)) as second:
        assert second.get('/api/analyses/1').json()['row_count'] == 2


def test_sorting_and_row_limit():
    result = analyze((HEADER + '2026-02-01,A,1,2,3,4\n2026-01-01,B,1,2,3,4\n').encode())
    assert result['records'][0]['location'] == 'B'
    with pytest.raises(ValueError, match='rows'):
        analyze((HEADER + '2026-01-01,A,1,2,3,4\n' * 10001).encode())
