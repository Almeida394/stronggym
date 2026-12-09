"""Testes do server.py. Correr na pasta do projeto:  python -m unittest discover -s tests -v"""
import concurrent.futures
import hashlib
import http.client
import json
from pathlib import Path
import sqlite3
import sys
import tempfile
import threading
import unittest
from unittest.mock import patch
from datetime import timedelta, date

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import server  # noqa: E402
from server import Application, make_server, today, password_valid, OWNER_PASSWORD_HASH  # noqa: E402

ADMIN = ('gestor.teste', 'Admin-Password-123')

class StrongGymTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.db = Path(self.tmp.name) / 'test.sqlite3'
        self.seed = Path(self.tmp.name) / 'seed.json'
        tomorrow = (date.fromisoformat(today()) + timedelta(days=1)).isoformat()
        seed = {'user': {'id': 'm1', 'name': 'Alex Teste', 'email': 'alex@example.com', 'plan': 'premium'},
                'plans': [{'id': 'premium', 'name': 'Premium', 'price': 39.9, 'features': []}, {'id': 'elite', 'name': 'Elite', 'price': 64.9, 'features': []}],
                'classes': [{'id': 'c1', 'title': 'HIIT', 'category': 'HIIT', 'trainer': 'João', 'date': today(), 'time': '23:59', 'duration': 45, 'capacity': 1, 'room': 'Sala 1'}],
                'products': [{'id': 'p1', 'name': 'Shaker', 'price': 12.9, 'stock': 2, 'category': 'Acessórios', 'icon': 'bottle'}, {'id': 'p2', 'name': 'T-shirt', 'price': 24.9, 'stock': 0, 'category': 'Roupa', 'icon': 'shirt'}],
                'challenges': [{'id': 'ch1', 'title': 'Treina', 'description': 'Dois treinos', 'target': 2, 'unit': 'treinos', 'points': 100}],
                'notices': [{'id': 'n1', 'title': 'Bem-vindo', 'body': 'Olá StrongGym', 'date': today()}],
                'occupancy': {'capacity': 1}}
        self.seed.write_text(json.dumps(seed))
        self.app = Application(self.db, demo=True, seed_path=self.seed, admin_username=ADMIN[0], admin_password=ADMIN[1])
        with self.app.connect() as db:
            item = self.app.record(db, 'classes', 'c1'); item['date'] = tomorrow
            self.app.put(db, 'classes', 'c1', item)
        self.member = self.register('membroteste', 'teste123')
        self.admin = self.login(*ADMIN)

    def tearDown(self):
        self.tmp.cleanup()

    def login(self, login, password, client='local'):
        status, result, headers = self.app.handle('POST', '/api/login', {}, {'username': login, 'password': password}, client=client)
        self.assertEqual(status, 200, result)
        self.assertIn('HttpOnly', headers['Set-Cookie'])
        self.assertIn('SameSite=Lax', headers['Set-Cookie'])
        return {'Cookie': headers['Set-Cookie'].split(';')[0], 'X-CSRF-Token': result['csrf']}

    def register(self, login='outro.membro', password='outra123', client='local'):
        status, result, headers = self.app.handle('POST', '/api/register', {}, {'username': login, 'password': password}, client=client)
        self.assertEqual(status, 200, result)
        self.assertEqual(result['user']['username'], login)
        return {'Cookie': headers['Set-Cookie'].split(';')[0], 'X-CSRF-Token': result['csrf']}

    def state(self, headers=None):
        status, result, _ = self.app.handle('GET', '/api/state', headers or self.member, {})
        self.assertEqual(status, 200, result)
        return result

    def act(self, action, expected=200, headers=None, **data):
        status, result, _ = self.app.handle('POST', '/api/action', headers or self.member, dict(data, action=action))
        self.assertEqual(status, expected, result)
        return result

    # ---------- Contas e sessões ----------
    def test_auth_role_and_csrf(self):
        self.assertEqual(self.app.handle('GET', '/api/state', {}, {})[0], 401)
        status, result, _ = self.app.handle('POST', '/api/login', {}, {'username': 'membroteste', 'password': 'errada'})
        self.assertEqual((status, result.get('code')), (401, 'wrong_password'))
        status, result, _ = self.app.handle('POST', '/api/login', {}, {'username': 'ninguem', 'password': 'x'})
        self.assertEqual((status, result.get('code')), (404, 'user_not_found'))
        self.assertNotIn('admin', self.state())
        self.assertIn('admin', self.state(self.admin))
        self.assertNotIn('password', json.dumps(self.state(self.admin)))
        self.act('admin.notice.add', 403, title='Aviso', body='Não permitido')
        self.act('checkin.toggle', 403, headers={'Cookie': self.member['Cookie']})
        self.act('account.update', name='Alex Teste', phone='912345678', goal='Força', role='admin')
        self.assertEqual(self.state()['user']['role'], 'member')

    def test_username_rules_duplicate_case_insensitive_and_logout(self):
        for bad in ('ab', 'com espaço', 'emoji😀', 'a' * 31):
            self.assertEqual(self.app.handle('POST', '/api/register', {}, {'username': bad, 'password': 'segura123'})[0], 400)
        self.assertEqual(self.app.handle('POST', '/api/register', {}, {'username': 'novo.membro', 'password': '1234'})[0], 400)
        self.assertEqual(self.app.handle('POST', '/api/register', {}, {'username': 'MembroTeste', 'password': 'segura123'})[0], 409)
        self.login('MEMBROTESTE', 'teste123')
        self.assertEqual(self.app.handle('POST', '/api/logout', self.member, {})[0], 200)
        self.assertEqual(self.app.handle('GET', '/api/state', self.member, {})[0], 401)

    def test_owner_accounts_exist_with_shared_hash(self):
        with self.app.connect() as db:
            rows = {r['username']: (r['password'], json.loads(r['data'])) for r in db.execute('SELECT * FROM users')}
        for login in ('RodrigoAlmeida', 'GuilhermeSantos'):
            stored, data = rows[login]
            self.assertEqual(stored, OWNER_PASSWORD_HASH)
            self.assertEqual((data['role'], data['plan']), ('admin', 'owner'))
        # O formato do demo.js (sal em texto, 100 000 iterações) é aceite.
        salt = 'abc123'
        web = 'web:' + salt + ':' + hashlib.pbkdf2_hmac('sha256', b'segredo', salt.encode(), 100_000).hex()
        self.assertTrue(password_valid('segredo', web))
        self.assertFalse(password_valid('outra', web))
        # Reiniciar não duplica os donos.
        self.app = Application(self.db, seed_path=self.seed)
        with self.app.connect() as db:
            self.assertEqual(db.execute("SELECT COUNT(*) FROM users WHERE username='RodrigoAlmeida'").fetchone()[0], 1)

    def test_demo_members_have_no_known_password(self):
        for password in ('StrongGym2026!', '12345', 'teste123'):
            self.assertNotEqual(self.app.handle('POST', '/api/login', {}, {'username': 'alex', 'password': password})[0], 200)

    def test_login_limit_is_per_ip_and_user(self):
        for _ in range(8):
            self.assertEqual(self.app.handle('POST', '/api/login', {}, {'username': ADMIN[0], 'password': 'errada'}, client='10.0.0.66')[0], 401)
        self.assertEqual(self.app.handle('POST', '/api/login', {}, {'username': ADMIN[0], 'password': ADMIN[1]}, client='10.0.0.66')[0], 429)
        # O administrador verdadeiro, noutro dispositivo, continua a entrar.
        self.login(*ADMIN, client='10.0.0.5')

    def test_register_limit_per_ip(self):
        for n in range(10):
            self.register(f'conta{n}', 'segura123', client='10.0.0.77')
        self.assertEqual(self.app.handle('POST', '/api/register', {}, {'username': 'conta99', 'password': 'segura123'}, client='10.0.0.77')[0], 429)
        self.register('conta99', 'segura123', client='10.0.0.78')

    def test_migrates_old_email_database(self):
        old = Path(self.tmp.name) / 'antiga.sqlite3'
        db = sqlite3.connect(old)
        try:
            db.execute('CREATE TABLE users(id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, password TEXT NOT NULL, data TEXT NOT NULL)')
            db.execute('CREATE TABLE attempts(email TEXT NOT NULL, at REAL NOT NULL)')
            db.execute('INSERT INTO users VALUES (?,?,?,?)', ('u1', 'velho@example.com', server.password_hash('Antiga-Password-1'),
                       json.dumps({'id': 'u1', 'name': 'Velho', 'email': 'velho@example.com', 'plan': 'premium', 'role': 'member'})))
            db.commit()
        finally:
            db.close()
        self.app = Application(old, seed_path=self.seed)
        headers = self.login('velho@example.com', 'Antiga-Password-1')
        self.assertEqual(self.state(headers)['user']['username'], 'velho@example.com')

    # ---------- Regras do ginásio ----------
    def test_capacity_and_duplicate_booking(self):
        other = self.register()
        self.act('class.book', id='c1')
        self.act('class.book', 409, id='c1')
        self.act('class.book', 409, headers=other, id='c1')
        self.assertEqual(self.state()['classes'][0]['booked'], 1)
        self.act('class.cancel', id='c1')
        self.act('class.book', headers=other, id='c1')
        self.assertEqual(self.state()['bookings'], [])

    def test_cannot_cancel_class_that_started(self):
        with self.app.connect() as db:
            self.app.put(db, 'classes', 'past', {'id': 'past', 'title': 'Antiga', 'category': 'HIIT', 'trainer': 'X', 'date': '2020-01-01', 'time': '10:00', 'duration': 45, 'capacity': 10, 'room': 'A'})
            db.execute('INSERT INTO bookings VALUES (?,?)', (self.state()['user']['id'], 'past'))
        self.act('class.cancel', 409, id='past')
        self.assertIn('past', self.state()['bookings'])

    def test_concurrent_last_class_place(self):
        other = self.register()
        def reserve(headers):
            return self.app.handle('POST', '/api/action', headers, {'action': 'class.book', 'id': 'c1'})[0]
        with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
            statuses = list(pool.map(reserve, [self.member, other]))
        self.assertEqual(sorted(statuses), [200, 409])
        self.assertEqual(self.state()['classes'][0]['booked'], 1)

    def test_checkin_capacity_and_admin_exit(self):
        other = self.register()
        self.act('checkin.toggle')
        self.assertEqual(self.state()['occupancy']['current'], 1)
        self.act('checkin.toggle', 409, headers=other)
        visit = self.state(self.admin)['admin']['visits'][0]
        self.act('admin.access.exit', headers=self.admin, id=visit['id'])
        self.assertEqual(self.state()['occupancy']['current'], 0)
        self.act('checkin.toggle', headers=other)
        self.act('checkin.toggle', headers=other)
        self.assertEqual(self.state(other)['stats']['weeklyVisits'], 1)

    def test_order_stock_authoritative_total_and_idempotency(self):
        self.act('order.create', items=[{'id': 'p1', 'qty': 2}], idempotencyKey='purchase-001', total=0)
        self.assertEqual(self.state()['orders'][0]['total'], 25.8)
        self.act('order.create', items=[{'id': 'p1', 'qty': 2}], idempotencyKey='purchase-001')
        self.assertEqual(len(self.state()['orders']), 1)
        self.act('order.create', 409, items=[{'id': 'p1', 'qty': 1}], idempotencyKey='purchase-001')
        self.act('order.create', 409, items=[{'id': 'p1', 'qty': 1}], idempotencyKey='purchase-002')

    def test_progress_persistence_and_isolation(self):
        other = self.register()
        self.act('progress.add', date=today(), weight=75.5, bodyFat=19, waist=82)
        self.act('progress.add', date=today(), weight=75.2, bodyFat=18.8, waist=81)
        self.app = Application(self.db, seed_path=self.seed)
        self.assertEqual(len(self.state()['progress']), 1)
        self.assertEqual(self.state()['progress'][0]['weight'], 75.2)
        self.assertEqual(self.state(other)['progress'], [])
        self.act('progress.add', 400, date=today(), weight='NaN', bodyFat=19, waist=82)

    def test_support_ownership_and_admin_reply(self):
        other = self.register()
        self.act('ticket.create', subject='Plano de treino', message='Quero alterar o meu plano.')
        ticket = self.state()['tickets'][0]
        self.assertEqual(self.state(other)['tickets'], [])
        self.act('admin.ticket.reply', 403, id=ticket['id'], reply='Resposta indevida')
        self.act('admin.ticket.reply', headers=self.admin, id=ticket['id'], reply='A equipa irá acompanhar-te amanhã.')
        self.assertEqual(self.state()['tickets'][0]['status'], 'Respondido')

    def test_admin_crm_staff_shifts_notices_and_plan(self):
        self.act('admin.lead.add', headers=self.admin, name='Joana Silva', email='joana@example.com', interest='Premium')
        lead = self.state(self.admin)['admin']['leads'][0]
        self.act('admin.lead.update', headers=self.admin, id=lead['id'], stage='Contactado')
        self.act('admin.lead.update', 400, headers=self.admin, id=lead['id'], stage='Invalid')
        self.act('admin.staff.add', headers=self.admin, name='João Costa', email='joao@example.com', role='Treinador')
        staff = self.state(self.admin)['admin']['staff'][0]
        self.act('admin.shift.add', headers=self.admin, staffId=staff['id'], date=today(), start='09:00', end='17:00')
        self.act('admin.shift.add', 409, headers=self.admin, staffId=staff['id'], date=today(), start='16:00', end='20:00')
        self.act('admin.notice.add', headers=self.admin, title='Horário especial', body='Fechamos às 20 horas.')
        self.assertEqual(len(self.state()['notices']), 2)
        self.act('notifications.read')
        self.assertTrue(all(n['read'] for n in self.state()['notices']))
        member_id = self.state()['user']['id']
        self.act('admin.plan.assign', headers=self.admin, memberId=member_id, title='Treino Personalizado', subtitle='Força', exercises=[{'name': 'Agachamento', 'sets': 4, 'reps': '10', 'rest': '90 s'}])
        self.assertEqual(self.state()['workout']['title'], 'Treino Personalizado')

    def test_workout_and_challenge_cannot_duplicate_points(self):
        self.act('challenge.join', id='ch1')
        self.act('workout.complete')
        points = self.state()['stats']['points']
        self.act('workout.complete', 409)
        self.act('challenge.join', id='ch1')
        self.assertEqual(self.state()['stats']['points'], points)
        self.assertEqual(self.state()['challenges'][0]['current'], 1)

    def test_monthly_challenge_reward_survives_rollover_once_per_month(self):
        with patch('server.today', return_value='2026-11-29'):
            self.act('challenge.join', id='ch1')
            self.act('workout.complete')
        with patch('server.today', return_value='2026-11-30'):
            self.act('workout.complete')
            self.assertEqual(self.state()['stats']['points'], 200)
            self.app = Application(self.db, seed_path=self.seed)
            self.assertEqual(self.state()['stats']['points'], 200)
        with patch('server.today', return_value='2026-12-01'):
            self.assertEqual(self.state()['challenges'][0]['current'], 0)
            self.act('workout.complete')
            self.assertEqual(self.state()['stats']['points'], 250)
        with patch('server.today', return_value='2026-12-02'):
            self.act('workout.complete')
            self.assertEqual(self.state()['stats']['points'], 400)
        with self.app.connect() as db:
            self.assertEqual(db.execute('SELECT COUNT(*) FROM challenge_rewards').fetchone()[0], 2)

    def test_subscription_hidden_plan_and_new_admin_class(self):
        self.act('subscription.change', plan='elite')
        self.assertEqual(self.state()['user']['plan'], 'elite')
        self.act('subscription.change', 404, plan='imaginary')
        self.act('subscription.change', 403, plan='owner')
        self.assertEqual(self.state()['user']['plan'], 'elite')
        tomorrow = (date.fromisoformat(today()) + timedelta(days=1)).isoformat()
        self.act('admin.class.add', headers=self.admin, title='Yoga', category='Yoga', trainer='Mariana', date=tomorrow, time='22:00', duration=60, capacity=12, room='Sala 2')
        self.assertEqual(len(self.state()['classes']), 2)
        self.act('admin.class.add', 409, headers=self.admin, title='Outra Yoga', category='Yoga', trainer='Mariana', date=tomorrow, time='22:30', duration=60, capacity=12, room='Sala 3')

    # ---------- HTTP ----------
    def test_http_site_files_private_files_and_api(self):
        srv = make_server(self.app, port=0)
        thread = threading.Thread(target=srv.serve_forever, daemon=True)
        thread.start()
        conn = http.client.HTTPConnection('127.0.0.1', srv.server_port, timeout=5)
        def get(path):
            conn.request('GET', path)
            response = conn.getresponse()
            return response.status, response.getheader('Content-Type'), response.read()
        try:
            status, mime, body = get('/config.js')
            self.assertEqual((status, mime), (200, 'text/javascript; charset=utf-8'))
            self.assertIn(b'false', body)
            self.assertEqual(get('/')[:2], (200, 'text/html; charset=utf-8'))
            self.assertEqual(get('/app.js')[:2], (200, 'text/javascript; charset=utf-8'))
            self.assertEqual(get('/manifest.json')[0], 200)
            self.assertIn(b'version', get('/__version')[2])
            for private in ('/server.py', '/%2e%2e/server.py', '/PALAVRA-PASSE-DONOS.txt', '/.gitignore', '/.git/config',
                            '/tests/test_server.py', '/desktop/main.go', '/stronggym.sqlite3', '/README.md', '/..%5cserver.py'):
                self.assertEqual(get(private)[0], 404, private)
            payload = json.dumps({'username': 'membroteste', 'password': 'teste123'})
            conn.request('POST', '/api/login', payload, {'Content-Type': 'application/json', 'Origin': 'https://evil.example'})
            response = conn.getresponse(); self.assertEqual(response.status, 403); response.read()
            conn.request('POST', '/api/login', payload, {'Content-Type': 'text/plain'})
            response = conn.getresponse(); self.assertEqual(response.status, 415); response.read()
            conn.request('POST', '/api/login', payload, {'Content-Type': 'application/json'})
            response = conn.getresponse(); self.assertEqual(response.status, 200)
            self.assertIn('HttpOnly', response.getheader('Set-Cookie')); response.read()
        finally:
            conn.close(); srv.shutdown(); srv.server_close(); thread.join()

if __name__ == '__main__':
    unittest.main()
