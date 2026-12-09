#!/usr/bin/env python3
"""StrongGym: servidor Python local (API + site), com dados guardados em SQLite.

Usa só a biblioteca padrão do Python 3.10+. Serve os ficheiros do site a partir desta pasta e
substitui /config.js para desligar o modo online (demo.js), por isso o site passa a usar esta API.

    python server.py               # base nova: planos, desafios e as contas dos donos
    python server.py --demo        # base nova com dados de exemplo (aulas, avisos, CRM...)
    python server.py --host 0.0.0.0  # acessível a outros dispositivos na mesma rede
"""
from __future__ import annotations
import argparse
import hashlib
import hmac
import json
import math
import os
from pathlib import Path, PurePosixPath
import re
import secrets
import sqlite3
import time
from datetime import date, datetime, timedelta
from http.cookies import SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit, unquote
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

ROOT = Path(__file__).resolve().parent
SESSION_SECONDS = 86400
try:
    LOCAL_TZ = ZoneInfo("Europe/Lisbon")
except ZoneInfoNotFoundError:
    # Algumas instalações de Python no Windows não têm a base de fusos IANA:
    # usa-se o fuso do sistema operativo, que deve estar em Lisboa.
    LOCAL_TZ = None

# Contas dos donos, iguais às da versão online (demo.js). O hash é o mesmo do demo.js
# (PBKDF2-SHA256, 100 000 iterações, sal em texto); a palavra-passe está em PALAVRA-PASSE-DONOS.txt.
OWNERS = [('RodrigoAlmeida', 'Rodrigo Almeida'), ('GuilhermeSantos', 'Guilherme Santos')]
OWNER_PASSWORD_HASH = 'web:0b7d054547275cc9d3a9b80b8becbf79:a07caf7ca747d75da411c99033a19cbd056d516b2c2cf4856cedf2761961b56a'
OWNER_PLAN = {'id': 'owner', 'name': 'Dono', 'price': 0, 'hidden': True,
              'features': ['Acesso total e gratuito', 'Área de membro e de administração', 'My Plan completo (ginásio e casa)', 'Leitor de comida no telemóvel, sem instalar a app']}

# Limites contra abuso (por endereço IP do cliente).
LOGIN_LIMIT_PER_USER = 8      # tentativas falhadas por utilizador e IP, em 15 minutos
LOGIN_LIMIT_PER_IP = 40       # tentativas falhadas por IP, em 15 minutos
REGISTER_LIMIT_PER_IP = 10    # contas novas por IP, numa hora

def local_now():
    return datetime.now(LOCAL_TZ) if LOCAL_TZ is not None else datetime.now().astimezone()

class ApiError(Exception):
    def __init__(self, message, status=400, code=None):
        super().__init__(message)
        self.status = status
        self.code = code

def now():
    return local_now().isoformat(timespec='seconds')

def today():
    return local_now().date().isoformat()

def encode(value):
    return json.dumps(value, ensure_ascii=False, separators=(',', ':'))

def text(value, label, minimum=1, maximum=500):
    if not isinstance(value, str) or not minimum <= len(value.strip()) <= maximum:
        raise ApiError(f'{label}: indique entre {minimum} e {maximum} caracteres.')
    return value.strip()

def email(value):
    result = text(value, 'Email', 3, 254).lower()
    if not re.fullmatch(r'[^\s@]+@[^\s@]+\.[^\s@]+', result):
        raise ApiError('Indique um email válido.')
    return result

def username(value):
    """Nome de utilizador de uma conta nova: as mesmas regras do formulário e do demo.js."""
    name = value.strip() if isinstance(value, str) else ''
    if not 3 <= len(name) <= 30:
        raise ApiError('Nome de utilizador: indique entre 3 e 30 caracteres.')
    if not re.fullmatch(r'[A-Za-z0-9._-]+', name):
        raise ApiError('O nome de utilizador só pode ter letras, números, pontos, hífens e underscores (sem espaços).')
    return name

def number(value, label, lower, upper, integer=False):
    if isinstance(value, bool):
        raise ApiError(f'{label}: valor inválido.')
    try:
        result = float(value)
    except (ValueError, TypeError):
        raise ApiError(f'{label}: valor inválido.')
    if not math.isfinite(result) or not lower <= result <= upper or (integer and result != int(result)):
        raise ApiError(f'{label}: indique um valor entre {lower} e {upper}.')
    return int(result) if integer else result

def day(value):
    result = text(value, 'Data', 10, 10)
    try:
        date.fromisoformat(result)
    except ValueError:
        raise ApiError('Data inválida.')
    return result

def clock(value):
    result = text(value, 'Hora', 5, 5)
    if not re.fullmatch(r'(?:[01]\d|2[0-3]):[0-5]\d', result):
        raise ApiError('Hora inválida.')
    return result

def password_hash(password):
    salt = secrets.token_hex(16)
    return salt + ':' + hashlib.pbkdf2_hmac('sha256', password.encode(), bytes.fromhex(salt), 210_000).hex()

def password_valid(password, stored):
    if stored.startswith('web:'):
        # Formato do demo.js (contas dos donos): sal em texto e 100 000 iterações.
        _, salt, digest = stored.split(':')
        actual = hashlib.pbkdf2_hmac('sha256', password.encode(), salt.encode(), 100_000).hex()
    else:
        salt, digest = stored.split(':')
        actual = hashlib.pbkdf2_hmac('sha256', password.encode(), bytes.fromhex(salt), 210_000).hex()
    return hmac.compare_digest(actual, digest)

def class_started(item):
    return item['date'] < today() or (item['date'] == today() and item['time'] <= local_now().strftime('%H:%M'))

SCHEMA = '''
PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, username TEXT UNIQUE NOT NULL COLLATE NOCASE, password TEXT NOT NULL, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), csrf TEXT NOT NULL, expires REAL NOT NULL);
CREATE TABLE IF NOT EXISTS attempts(key TEXT NOT NULL, at REAL NOT NULL);
CREATE TABLE IF NOT EXISTS records(kind TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY(kind,id));
CREATE TABLE IF NOT EXISTS bookings(user_id TEXT NOT NULL REFERENCES users(id), class_id TEXT NOT NULL, PRIMARY KEY(user_id,class_id));
CREATE TABLE IF NOT EXISTS visits(id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), entered TEXT NOT NULL, exited TEXT);
CREATE UNIQUE INDEX IF NOT EXISTS one_active_visit ON visits(user_id) WHERE exited IS NULL;
CREATE TABLE IF NOT EXISTS workouts(user_id TEXT PRIMARY KEY REFERENCES users(id), data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS completions(user_id TEXT NOT NULL REFERENCES users(id), day TEXT NOT NULL, PRIMARY KEY(user_id,day));
CREATE TABLE IF NOT EXISTS progress(id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), day TEXT NOT NULL, data TEXT NOT NULL, UNIQUE(user_id,day));
CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), idem TEXT NOT NULL, fingerprint TEXT NOT NULL, data TEXT NOT NULL, UNIQUE(user_id,idem));
CREATE TABLE IF NOT EXISTS challenge_joins(user_id TEXT NOT NULL REFERENCES users(id), challenge_id TEXT NOT NULL, PRIMARY KEY(user_id,challenge_id));
CREATE TABLE IF NOT EXISTS challenge_rewards(user_id TEXT NOT NULL REFERENCES users(id), challenge_id TEXT NOT NULL, month TEXT NOT NULL, points INTEGER NOT NULL, PRIMARY KEY(user_id,challenge_id,month));
CREATE TABLE IF NOT EXISTS notice_reads(user_id TEXT NOT NULL REFERENCES users(id), notice_id TEXT NOT NULL, PRIMARY KEY(user_id,notice_id));
CREATE TABLE IF NOT EXISTS tickets(id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);
'''

class ClosingConnection(sqlite3.Connection):
    def __exit__(self, *args):
        try:
            return super().__exit__(*args)
        finally:
            self.close()

class Application:
    def __init__(self, database, demo=False, seed_path=None, admin_username=None, admin_password=None, secure_cookie=False):
        self.database = str(database)
        self.secure_cookie = secure_cookie
        self._dummy_hash = password_hash(secrets.token_urlsafe(32))
        self.seed_path = Path(seed_path or ROOT / 'demo-seed.json')
        with self.connect() as db:
            self.migrate(db)
            db.executescript(SCHEMA)
            if not db.execute('SELECT 1 FROM settings WHERE key=?', ('initialized',)).fetchone():
                self.initialize(db, demo)
                if admin_username and admin_password:
                    self.new_user(db, admin_username, username(admin_username), text(admin_password, 'Palavra-passe', 12, 256), 'admin')
                db.execute('INSERT INTO settings VALUES (?,?)', ('initialized', now()))
            self.ensure_owners(db)
            # Acerta os prémios dos desafios do mês só no arranque (o /api/state é só de leitura).
            for row in db.execute('SELECT id FROM users').fetchall():
                self.award_monthly_challenges(db, row['id'])

    @staticmethod
    def migrate(db):
        """Bases da versão anterior (login por email): o email passa a ser o nome de utilizador."""
        users = [r[1] for r in db.execute('PRAGMA table_info(users)')]
        if 'email' in users and 'username' not in users:
            db.execute('ALTER TABLE users RENAME COLUMN email TO username')
            for row in db.execute('SELECT id, username, data FROM users').fetchall():
                data = json.loads(row['data']); data.setdefault('username', row['username'])
                db.execute('UPDATE users SET data=? WHERE id=?', (encode(data), row['id']))
        attempts = [r[1] for r in db.execute('PRAGMA table_info(attempts)')]
        if attempts and 'key' not in attempts:
            db.execute('DROP TABLE attempts')

    def initialize(self, db, demo):
        seed = json.loads(self.seed_path.read_text(encoding='utf-8')) if self.seed_path.exists() else {}
        if demo and seed.get('classes'):
            # Desloca as datas de exemplo para começarem hoje.
            offset = date.fromisoformat(today()) - date.fromisoformat(min(c['date'] for c in seed['classes']))
            def rebase(value):
                if isinstance(value, dict):
                    return {k: rebase(v) for k, v in value.items()}
                if isinstance(value, list):
                    return [rebase(v) for v in value]
                if isinstance(value, str) and re.match(r'^\d{4}-\d{2}-\d{2}(?:T|$)', value):
                    return (date.fromisoformat(value[:10]) + offset).isoformat() + value[10:]
                return value
            seed = rebase(seed)
        # Como na versão online: a base começa com os planos e os desafios.
        for key in ('plans', 'challenges') + (('classes', 'products') if demo else ()):
            for record in seed.get(key, []):
                record = {k: v for k, v in record.items() if k not in ('booked', 'joined', 'progress', 'current')}
                self.put(db, key, str(record['id']), record)
        db.execute('INSERT INTO settings VALUES (?,?)', ('capacity', str(seed.get('occupancy', {}).get('capacity', 80))))
        if not demo:
            return
        # Dados de exemplo. Os membros de exemplo têm palavras-passe aleatórias: ninguém entra com eles.
        base = seed.get('user', {})
        def login_of(person):
            return re.sub(r'[^A-Za-z0-9._-]', '', (person.get('email') or person.get('name') or 'membro').split('@')[0])[:30] or 'membro'
        member = self.new_user(db, base.get('name', 'Membro'), login_of(base), secrets.token_urlsafe(32), 'member', base)
        for other in seed.get('admin', {}).get('members', []):
            if str(other.get('id')) != member['id'] and other.get('role') != 'admin':
                self.new_user(db, other['name'], login_of(other), secrets.token_urlsafe(32), 'member', other)
        for challenge in seed.get('challenges', []):
            if challenge.get('joined'):
                db.execute('INSERT INTO challenge_joins VALUES (?,?)', (member['id'], str(challenge['id'])))
        for kind in ('leads', 'staff', 'shifts'):
            for item in seed.get('admin', {}).get(kind, []):
                self.put(db, kind, str(item['id']), item)
        for item in seed.get('notices', []):
            self.put(db, 'notices', str(item['id']), {k: v for k, v in item.items() if k != 'read'})
        if seed.get('workout'):
            workout = {k: v for k, v in seed['workout'].items() if k != 'completedDates'}
            db.execute('INSERT OR REPLACE INTO workouts VALUES (?,?)', (member['id'], encode(workout)))
            for completed_day in seed['workout'].get('completedDates', []):
                db.execute('INSERT OR IGNORE INTO completions VALUES (?,?)', (member['id'], completed_day))
        for item in seed.get('progress', []):
            db.execute('INSERT OR IGNORE INTO progress VALUES (?,?,?,?)', (str(item.get('id', secrets.token_hex(8))), member['id'], item['date'], encode(item)))
        for item in seed.get('visits', []):
            entered = item.get('entered') or item['date'] + 'T09:00:00+00:00'
            exited = item.get('exited') or item['date'] + 'T10:00:00+00:00'
            db.execute('INSERT OR IGNORE INTO visits VALUES (?,?,?,?)', (str(item.get('id', secrets.token_hex(8))), member['id'], entered, exited))

    def ensure_owners(self, db):
        self.put(db, 'plans', OWNER_PLAN['id'], OWNER_PLAN)
        for login, name in OWNERS:
            if not db.execute('SELECT 1 FROM users WHERE username=? COLLATE NOCASE', (login,)).fetchone():
                self.new_user(db, name, login, None, 'admin', {'plan': OWNER_PLAN['id']}, stored_hash=OWNER_PASSWORD_HASH)

    def connect(self):
        connection = sqlite3.connect(self.database, timeout=15, factory=ClosingConnection)
        connection.row_factory = sqlite3.Row
        connection.execute('PRAGMA foreign_keys=ON')
        return connection

    @staticmethod
    def put(db, kind, identifier, data):
        db.execute('INSERT OR REPLACE INTO records VALUES (?,?,?)', (kind, identifier, encode(data)))

    @staticmethod
    def records(db, kind):
        return [json.loads(row['data']) for row in db.execute('SELECT data FROM records WHERE kind=? ORDER BY rowid', (kind,))]

    @staticmethod
    def record(db, kind, identifier):
        row = db.execute('SELECT data FROM records WHERE kind=? AND id=?', (kind, str(identifier))).fetchone()
        if not row:
            raise ApiError('Registo não encontrado.', 404)
        return json.loads(row['data'])

    def new_user(self, db, name, login, password, role='member', base=None, stored_hash=None):
        base = base or {}
        plans = [p for p in self.records(db, 'plans') if not p.get('hidden')]
        user = {'id': str(base.get('id', secrets.token_hex(10))), 'username': login, 'name': name, 'email': base.get('email', ''),
                'phone': base.get('phone', ''), 'goal': base.get('goal', 'Melhorar a forma física'),
                'plan': base.get('plan', plans[0]['id'] if plans else 'basic'), 'role': role, 'memberSince': base.get('memberSince', today())}
        db.execute('INSERT INTO users VALUES (?,?,?,?)', (user['id'], login, stored_hash or password_hash(password), encode(user)))
        return user

    def session(self, db, headers):
        cookies = SimpleCookie()
        try:
            cookies.load(headers.get('Cookie', ''))
            token = cookies['stronggym_session'].value
        except (KeyError, ValueError):
            raise ApiError('Inicia sessão para continuar.', 401)
        row = db.execute('SELECT s.*,u.data FROM sessions s JOIN users u ON u.id=s.user_id WHERE token=? AND expires>?', (token, time.time())).fetchone()
        if not row:
            raise ApiError('Sessão expirada. Inicia sessão novamente.', 401)
        return json.loads(row['data']), row['csrf'], token

    def login_session(self, db, user):
        token, csrf = secrets.token_urlsafe(32), secrets.token_urlsafe(32)
        db.execute('DELETE FROM sessions WHERE expires<?', (time.time(),))
        db.execute('INSERT INTO sessions VALUES (?,?,?,?)', (token, user['id'], csrf, time.time() + SESSION_SECONDS))
        cookie = f'stronggym_session={token}; HttpOnly; SameSite=Lax; Path=/; Max-Age={SESSION_SECONDS}'
        if self.secure_cookie:
            cookie += '; Secure'
        return 200, {'user': user, 'csrf': csrf}, {'Set-Cookie': cookie}

    @staticmethod
    def attempts(db, key, seconds):
        return db.execute('SELECT COUNT(*) FROM attempts WHERE key=? AND at>?', (key, time.time() - seconds)).fetchone()[0]

    def authenticate(self, db, path, data, client):
        db.execute('DELETE FROM attempts WHERE at<?', (time.time() - 3600,))
        password = data.get('password')
        if path == '/api/register':
            login = username(data.get('username'))
            password = text(password, 'Palavra-passe', 5, 200)
            if self.attempts(db, f'register|{client}', 3600) >= REGISTER_LIMIT_PER_IP:
                raise ApiError('Foram criadas demasiadas contas a partir deste dispositivo. Tenta novamente mais tarde.', 429)
            if db.execute('SELECT 1 FROM users WHERE username=? COLLATE NOCASE', (login,)).fetchone():
                raise ApiError('Já existe uma conta com este nome de utilizador. Escolhe outro.', 409)
            db.execute('INSERT INTO attempts VALUES (?,?)', (f'register|{client}', time.time()))
            return self.login_session(db, self.new_user(db, login, login, password))
        # Login: aceita também nomes antigos (emails de bases da versão anterior).
        login = text(data.get('username'), 'Nome de utilizador', 1, 254)
        password = text(password, 'Palavra-passe', 1, 256)
        user_key, ip_key = f'login|{client}|{login.lower()}', f'loginip|{client}'
        if self.attempts(db, user_key, 900) >= LOGIN_LIMIT_PER_USER or self.attempts(db, ip_key, 900) >= LOGIN_LIMIT_PER_IP:
            raise ApiError('Demasiadas tentativas. Tenta novamente dentro de 15 minutos.', 429)
        row = db.execute('SELECT * FROM users WHERE username=? COLLATE NOCASE', (login,)).fetchone()
        valid = password_valid(password, row['password'] if row else self._dummy_hash)
        if not row or not valid:
            db.execute('INSERT INTO attempts VALUES (?,?)', (user_key, time.time()))
            db.execute('INSERT INTO attempts VALUES (?,?)', (ip_key, time.time()))
            db.commit()
            if not row:
                raise ApiError(f'O utilizador "{login}" não existe. Para entrares, tens primeiro de te registar com um nome de utilizador e uma palavra-passe.', 404, 'user_not_found')
            raise ApiError('Palavra-passe incorreta.', 401, 'wrong_password')
        db.execute('DELETE FROM attempts WHERE key=?', (user_key,))
        return self.login_session(db, json.loads(row['data']))

    def handle(self, method, path, headers, data, client='local'):
        try:
            with self.connect() as db:
                # Serializa leituras e escritas das alterações, incluindo lotação e stock.
                db.execute('BEGIN IMMEDIATE' if method != 'GET' else 'BEGIN')
                if method == 'POST' and path in ('/api/login', '/api/register'):
                    return self.authenticate(db, path, data, client)
                user, csrf, token = self.session(db, headers)
                if method == 'GET' and path == '/api/state':
                    result = self.state(db, user)
                    result['csrf'] = csrf
                    return 200, result, {}
                if method != 'POST':
                    raise ApiError('Endpoint não encontrado.', 404)
                supplied = headers.get('X-CSRF-Token', '')
                if not isinstance(supplied, str) or not hmac.compare_digest(supplied, csrf):
                    raise ApiError('Pedido de segurança inválido. Atualiza a página.', 403)
                if path == '/api/logout':
                    db.execute('DELETE FROM sessions WHERE token=?', (token,))
                    return 200, {'ok': True}, {'Set-Cookie': 'stronggym_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0'}
                if path != '/api/action':
                    raise ApiError('Endpoint não encontrado.', 404)
                message = self.action(db, user, data)
                return 200, {'ok': True, 'message': message or 'Guardado com sucesso.'}, {}
        except ApiError as error:
            body = {'error': str(error)}
            if error.code:
                body['code'] = error.code
            return error.status, body, {}
        except sqlite3.IntegrityError:
            return 409, {'error': 'Este registo já existe ou foi alterado. Atualiza a página.'}, {}

    def state(self, db, user):
        uid = user['id']
        classes = self.records(db, 'classes')
        for item in classes:
            item['booked'] = db.execute('SELECT COUNT(*) FROM bookings WHERE class_id=?', (str(item['id']),)).fetchone()[0]
        visits = [{'id': r['id'], 'date': r['entered'][:10], 'entered': r['entered'], 'exited': r['exited']} for r in db.execute('SELECT * FROM visits WHERE user_id=? ORDER BY entered DESC', (uid,))]
        completed = [r[0] for r in db.execute('SELECT day FROM completions WHERE user_id=? ORDER BY day', (uid,))]
        workout_row = db.execute('SELECT data FROM workouts WHERE user_id=?', (uid,)).fetchone()
        workout = json.loads(workout_row[0]) if workout_row else {'id': 'starter', 'title': 'Treino de adaptação', 'subtitle': 'Plano inicial · corpo inteiro', 'trainer': 'Equipa StrongGym', 'exercises': [{'name': 'Agachamento', 'sets': 3, 'reps': '12', 'rest': '60 s'}, {'name': 'Remada', 'sets': 3, 'reps': '12', 'rest': '60 s'}, {'name': 'Prancha', 'sets': 3, 'reps': '30 s', 'rest': '45 s'}]}
        workout['completedDates'] = completed
        active_days = {v['date'] for v in visits} | set(completed)
        local_day = date.fromisoformat(today())
        monday = (local_day - timedelta(days=local_day.weekday())).isoformat()
        visit_days = {v['date'] for v in visits}
        weekly = len([d for d in visit_days if monday <= d <= today()])
        cursor, streak = local_day, 0
        if cursor.isoformat() not in active_days:
            cursor -= timedelta(days=1)
        while cursor.isoformat() in active_days:
            streak += 1
            cursor -= timedelta(days=1)
        challenges = self.records(db, 'challenges')
        joined = {r[0] for r in db.execute('SELECT challenge_id FROM challenge_joins WHERE user_id=?', (uid,))}
        points = len(visit_days) * 25 + len(completed) * 50
        points += db.execute('SELECT COALESCE(SUM(points),0) FROM challenge_rewards WHERE user_id=?', (uid,)).fetchone()[0]
        for item in challenges:
            item['joined'] = str(item['id']) in joined
            days = completed if item.get('unit') in ('treinos', 'workouts') else visit_days
            item['current'] = len([d for d in days if d[:7] == today()[:7]])
        notices = self.records(db, 'notices')
        reads = {r[0] for r in db.execute('SELECT notice_id FROM notice_reads WHERE user_id=?', (uid,))}
        for item in notices:
            item['read'] = str(item['id']) in reads
        result = {'user': user, 'plans': self.records(db, 'plans'), 'classes': classes,
                  'bookings': [r[0] for r in db.execute('SELECT class_id FROM bookings WHERE user_id=?', (uid,))],
                  'visits': visits, 'workout': workout,
                  'progress': [json.loads(r[0]) for r in db.execute('SELECT data FROM progress WHERE user_id=? ORDER BY day', (uid,))],
                  'products': self.records(db, 'products'),
                  'orders': [json.loads(r[0]) for r in db.execute('SELECT data FROM orders WHERE user_id=? ORDER BY rowid DESC', (uid,))],
                  'challenges': challenges, 'notices': notices,
                  'tickets': [json.loads(r[0]) for r in db.execute('SELECT data FROM tickets WHERE user_id=? ORDER BY rowid DESC', (uid,))],
                  'occupancy': {'current': db.execute('SELECT COUNT(*) FROM visits WHERE exited IS NULL').fetchone()[0], 'capacity': int(db.execute('SELECT value FROM settings WHERE key=?', ('capacity',)).fetchone()[0])},
                  'stats': {'weeklyVisits': weekly, 'weeklyGoal': 4, 'points': points, 'streak': streak}}
        if user['role'] == 'admin':
            members = [json.loads(r[0]) for r in db.execute('SELECT data FROM users ORDER BY rowid')]
            member_names = {u['id']: u['name'] for u in members}
            all_tickets = []
            for r in db.execute('SELECT * FROM tickets ORDER BY rowid DESC'):
                item = json.loads(r['data'])
                item.update(memberId=r['user_id'], memberName=member_names.get(r['user_id'], 'Membro'))
                all_tickets.append(item)
            all_visits = [{'id': r['id'], 'memberId': r['user_id'], 'name': member_names.get(r['user_id'], 'Membro'), 'date': r['entered'][:10], 'entered': r['entered'], 'exited': r['exited']} for r in db.execute('SELECT * FROM visits ORDER BY entered DESC LIMIT 500')]
            totals = {}
            for r in db.execute('SELECT data FROM orders'):
                item = json.loads(r[0]); month = item['date'][:7]
                totals[month] = round(totals.get(month, 0) + item['total'], 2)
            result['admin'] = {'members': members, 'leads': self.records(db, 'leads'), 'staff': self.records(db, 'staff'), 'shifts': self.records(db, 'shifts'), 'tickets': all_tickets, 'visits': all_visits,
                               'revenue': [{'month': month, 'value': value} for month, value in sorted(totals.items())]}
        return result

    def award_monthly_challenges(self, db, uid):
        """Regista uma vez, no mês atual, o prémio de cada desafio em que o membro participa."""
        month = today()[:7]
        visits = db.execute('SELECT COUNT(DISTINCT substr(entered,1,10)) FROM visits WHERE user_id=? AND substr(entered,1,7)=?', (uid, month)).fetchone()[0]
        workouts = db.execute('SELECT COUNT(*) FROM completions WHERE user_id=? AND substr(day,1,7)=?', (uid, month)).fetchone()[0]
        joined = {r[0] for r in db.execute('SELECT challenge_id FROM challenge_joins WHERE user_id=?', (uid,))}
        for challenge in self.records(db, 'challenges'):
            current = workouts if challenge.get('unit') in ('treinos', 'workouts') else visits
            if str(challenge['id']) in joined and current >= challenge['target']:
                db.execute('INSERT OR IGNORE INTO challenge_rewards VALUES (?,?,?,?)', (uid, str(challenge['id']), month, challenge['points']))

    def action(self, db, user, data):
        action = text(data.get('action'), 'Ação', 1, 80)
        uid = user['id']
        if action.startswith('admin.') and user['role'] != 'admin':
            raise ApiError('Esta ação requer acesso de administração.', 403)
        identifier = str(data.get('id', ''))
        if action == 'account.update':
            user.update(name=text(data.get('name'), 'Nome', 2, 100), phone=text(data.get('phone', ''), 'Telefone', 0, 30), goal=text(data.get('goal', ''), 'Objetivo', 0, 300))
            db.execute('UPDATE users SET data=? WHERE id=?', (encode(user), uid))
        elif action == 'subscription.change':
            plan = self.record(db, 'plans', data.get('plan'))
            if plan.get('hidden') and user['role'] != 'admin':
                raise ApiError('Este plano não está disponível.', 403)
            user['plan'] = plan['id']
            db.execute('UPDATE users SET data=? WHERE id=?', (encode(user), uid))
            return 'Plano atualizado. Não foi efetuada qualquer cobrança.'
        elif action in ('class.book', 'class.cancel'):
            item = self.record(db, 'classes', identifier)
            if class_started(item):
                raise ApiError('Esta aula já começou.', 409)
            if action == 'class.cancel':
                db.execute('DELETE FROM bookings WHERE user_id=? AND class_id=?', (uid, identifier))
                return 'Reserva cancelada.'
            if db.execute('SELECT 1 FROM bookings WHERE user_id=? AND class_id=?', (uid, identifier)).fetchone():
                raise ApiError('Já tens uma reserva nesta aula.', 409)
            if db.execute('SELECT COUNT(*) FROM bookings WHERE class_id=?', (identifier,)).fetchone()[0] >= item['capacity']:
                raise ApiError('Esta aula está esgotada.', 409)
            for old in db.execute('SELECT class_id FROM bookings WHERE user_id=?', (uid,)):
                other = self.record(db, 'classes', old[0])
                start = datetime.fromisoformat(item['date'] + 'T' + item['time'])
                previous = datetime.fromisoformat(other['date'] + 'T' + other['time'])
                if start < previous + timedelta(minutes=other['duration']) and previous < start + timedelta(minutes=item['duration']):
                    raise ApiError('Já tens uma aula reservada neste horário.', 409)
            db.execute('INSERT INTO bookings VALUES (?,?)', (uid, identifier))
            return 'Lugar reservado. Bom treino!'
        elif action == 'checkin.toggle':
            active = db.execute('SELECT id FROM visits WHERE user_id=? AND exited IS NULL', (uid,)).fetchone()
            if active:
                db.execute('UPDATE visits SET exited=? WHERE id=?', (now(), active['id']))
                return 'Check-out registado. Até ao próximo treino!'
            occupancy = db.execute('SELECT COUNT(*) FROM visits WHERE exited IS NULL').fetchone()[0]
            capacity = int(db.execute('SELECT value FROM settings WHERE key=?', ('capacity',)).fetchone()[0])
            if occupancy >= capacity:
                raise ApiError('Lotação máxima atingida. Aguarda uma vaga.', 409)
            db.execute('INSERT INTO visits VALUES (?,?,?,NULL)', (secrets.token_hex(10), uid, now()))
            self.award_monthly_challenges(db, uid)
            return 'Check-in registado. Bem-vindo à StrongGym!'
        elif action == 'workout.complete':
            if db.execute('SELECT 1 FROM completions WHERE user_id=? AND day=?', (uid, today())).fetchone():
                raise ApiError('O treino de hoje já foi concluído.', 409)
            db.execute('INSERT INTO completions VALUES (?,?)', (uid, today()))
            self.award_monthly_challenges(db, uid)
            return 'Treino concluído. Ganhaste 50 pontos!'
        elif action == 'progress.add':
            measured = day(data.get('date', today()))
            if measured > today():
                raise ApiError('A data não pode ser futura.')
            entry = {'id': secrets.token_hex(10), 'date': measured, 'weight': number(data.get('weight'), 'Peso', 20, 400),
                     'bodyFat': number(data.get('bodyFat'), 'Gordura corporal', 1, 70), 'waist': number(data.get('waist'), 'Cintura', 30, 250)}
            existing = db.execute('SELECT id FROM progress WHERE user_id=? AND day=?', (uid, measured)).fetchone()
            if existing:
                entry['id'] = existing['id']
                db.execute('UPDATE progress SET data=? WHERE id=?', (encode(entry), existing['id']))
            else:
                db.execute('INSERT INTO progress VALUES (?,?,?,?)', (entry['id'], uid, measured, encode(entry)))
        elif action == 'order.create':
            # A loja saiu do site, mas a API mantém as encomendas de demonstração.
            items = data.get('items')
            if not isinstance(items, list) or not 1 <= len(items) <= 50:
                raise ApiError('Adiciona produtos ao carrinho.')
            idem = text(data.get('idempotencyKey'), 'Identificador de compra', 8, 100)
            quantities = {}
            for item in items:
                if not isinstance(item, dict):
                    raise ApiError('Produto inválido.')
                product_id = text(item.get('id'), 'Produto', 1, 100)
                quantities[product_id] = quantities.get(product_id, 0) + number(item.get('qty'), 'Quantidade', 1, 99, True)
            fingerprint = encode(sorted(quantities.items()))
            existing = db.execute('SELECT fingerprint FROM orders WHERE user_id=? AND idem=?', (uid, idem)).fetchone()
            if existing:
                if existing[0] != fingerprint:
                    raise ApiError('O identificador desta compra já foi utilizado.', 409)
                return 'Compra de demonstração já registada.'
            purchased, total_cents = [], 0
            for pid, quantity in quantities.items():
                product = self.record(db, 'products', pid)
                if product['stock'] < quantity:
                    raise ApiError(f'Stock insuficiente: {product["name"]}.', 409)
                cents = round(product['price'] * 100)
                purchased.append({'id': pid, 'name': product['name'], 'qty': quantity, 'price': cents / 100})
                total_cents += cents * quantity
                product['stock'] -= quantity
                self.put(db, 'products', pid, product)
            order = {'id': 'SG-' + secrets.token_hex(4).upper(), 'date': now(), 'total': total_cents / 100, 'status': 'demo', 'items': purchased}
            db.execute('INSERT INTO orders VALUES (?,?,?,?,?)', (order['id'], uid, idem, fingerprint, encode(order)))
            return 'Compra de demonstração registada. Não foi efetuada qualquer cobrança.'
        elif action == 'challenge.join':
            self.record(db, 'challenges', identifier)
            db.execute('INSERT OR IGNORE INTO challenge_joins VALUES (?,?)', (uid, identifier))
            self.award_monthly_challenges(db, uid)
            return 'Estás no desafio. Vamos a isso!'
        elif action == 'notifications.read':
            for item in self.records(db, 'notices'):
                db.execute('INSERT OR IGNORE INTO notice_reads VALUES (?,?)', (uid, str(item['id'])))
        elif action == 'ticket.create':
            item = {'id': 'SUP-' + secrets.token_hex(4).upper(), 'subject': text(data.get('subject'), 'Assunto', 3, 120), 'message': text(data.get('message'), 'Mensagem', 5, 3000), 'status': 'Aberto', 'date': now(), 'reply': ''}
            db.execute('INSERT INTO tickets VALUES (?,?,?)', (item['id'], uid, encode(item)))
            return 'Pedido enviado. A equipa irá responder aqui.'
        elif action == 'admin.lead.add':
            item = {'id': secrets.token_hex(8), 'name': text(data.get('name'), 'Nome', 2, 100), 'email': email(data.get('email')), 'interest': text(data.get('interest'), 'Interesse', 2, 150), 'stage': 'Novo', 'date': today()}
            self.put(db, 'leads', item['id'], item)
        elif action == 'admin.lead.update':
            item = self.record(db, 'leads', identifier)
            stage = text(data.get('stage'), 'Estado', 1, 50)
            if stage not in ('Novo', 'Contactado', 'Visita marcada', 'Convertido', 'Perdido'):
                raise ApiError('Estado de lead inválido.')
            item['stage'] = stage
            self.put(db, 'leads', identifier, item)
        elif action == 'admin.staff.add':
            item = {'id': secrets.token_hex(8), 'name': text(data.get('name'), 'Nome', 2, 100), 'email': email(data.get('email')), 'role': text(data.get('role'), 'Função', 2, 80)}
            self.put(db, 'staff', item['id'], item)
        elif action == 'admin.shift.add':
            staff_id = text(data.get('staffId'), 'Funcionário', 1, 100)
            self.record(db, 'staff', staff_id)
            item = {'id': secrets.token_hex(8), 'staffId': staff_id, 'date': day(data.get('date')), 'start': clock(data.get('start')), 'end': clock(data.get('end'))}
            if item['start'] >= item['end']:
                raise ApiError('A hora de fim deve ser posterior à hora de início.')
            for other in self.records(db, 'shifts'):
                if other['staffId'] == staff_id and other['date'] == item['date'] and item['start'] < other['end'] and other['start'] < item['end']:
                    raise ApiError('Este funcionário já tem um turno neste horário.', 409)
            self.put(db, 'shifts', item['id'], item)
        elif action == 'admin.notice.add':
            item = {'id': secrets.token_hex(8), 'title': text(data.get('title'), 'Título', 3, 120), 'body': text(data.get('body'), 'Aviso', 3, 2000), 'date': now()}
            self.put(db, 'notices', item['id'], item)
        elif action == 'admin.ticket.reply':
            row = db.execute('SELECT data FROM tickets WHERE id=?', (identifier,)).fetchone()
            if not row:
                raise ApiError('Pedido não encontrado.', 404)
            item = json.loads(row['data'])
            item.update(reply=text(data.get('reply'), 'Resposta', 3, 3000), status='Respondido')
            db.execute('UPDATE tickets SET data=? WHERE id=?', (encode(item), identifier))
        elif action == 'admin.plan.assign':
            member_id = text(data.get('memberId'), 'Membro', 1, 100)
            if not db.execute('SELECT 1 FROM users WHERE id=?', (member_id,)).fetchone():
                raise ApiError('Membro não encontrado.', 404)
            exercises = data.get('exercises')
            if not isinstance(exercises, list) or not 1 <= len(exercises) <= 30:
                raise ApiError('Adiciona entre 1 e 30 exercícios.')
            valid = []
            for exercise in exercises:
                if not isinstance(exercise, dict):
                    raise ApiError('Exercício inválido.')
                valid.append({'name': text(exercise.get('name'), 'Exercício', 2, 120), 'sets': number(exercise.get('sets'), 'Séries', 1, 20, True), 'reps': text(str(exercise.get('reps', '')), 'Repetições', 1, 50), 'rest': text(str(exercise.get('rest', '')), 'Descanso', 1, 50)})
            item = {'id': secrets.token_hex(8), 'title': text(data.get('title'), 'Título', 3, 120), 'subtitle': text(data.get('subtitle', ''), 'Descrição', 0, 300), 'trainer': user['name'], 'exercises': valid}
            db.execute('INSERT OR REPLACE INTO workouts VALUES (?,?)', (member_id, encode(item)))
        elif action == 'admin.class.add':
            item = {'id': secrets.token_hex(8), 'title': text(data.get('title'), 'Título', 2, 100), 'category': text(data.get('category'), 'Categoria', 2, 50), 'trainer': text(data.get('trainer'), 'Instrutor', 2, 100), 'date': day(data.get('date')), 'time': clock(data.get('time')), 'duration': number(data.get('duration'), 'Duração', 10, 240, True), 'capacity': number(data.get('capacity'), 'Lotação', 1, 200, True), 'room': text(data.get('room'), 'Sala', 1, 80)}
            start = datetime.fromisoformat(item['date'] + 'T' + item['time'])
            if start <= local_now().replace(tzinfo=None):
                raise ApiError('Não é possível criar uma aula no passado.')
            for other in self.records(db, 'classes'):
                if other['room'].casefold() != item['room'].casefold() and other['trainer'].casefold() != item['trainer'].casefold():
                    continue
                previous = datetime.fromisoformat(other['date'] + 'T' + other['time'])
                if start < previous + timedelta(minutes=other['duration']) and previous < start + timedelta(minutes=item['duration']):
                    raise ApiError('A sala ou o instrutor já tem uma aula neste horário.', 409)
            self.put(db, 'classes', item['id'], item)
        elif action == 'admin.access.exit':
            count = db.execute('UPDATE visits SET exited=? WHERE id=? AND exited IS NULL', (now(), identifier)).rowcount
            if not count:
                raise ApiError('Entrada ativa não encontrada.', 404)
        else:
            raise ApiError('Ação não encontrada.', 404)

# ---------- Ficheiros do site ----------
# Só se servem ficheiros do site, nunca o código do servidor, a base de dados ou ficheiros escondidos.
MIME = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
        '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
        '.webp': 'image/webp', '.ico': 'image/x-icon', '.exe': 'application/octet-stream'}
PRIVATE_DIRS = {'desktop', 'tests', '__pycache__'}

def public_file(path):
    relative = path.lstrip('/') or 'index.html'
    parts = PurePosixPath(relative).parts
    if not parts or '\\' in relative or any(p.startswith('.') for p in parts) or parts[0] in PRIVATE_DIRS:
        return None
    target = (ROOT / relative).resolve()
    if not target.is_relative_to(ROOT) or not target.is_file() or target.suffix.lower() not in MIME:
        return None
    return target

def site_version():
    """Muda sempre que um ficheiro do site muda: a página recarrega sozinha (ver startLiveReload no app.js)."""
    files = [p for p in ROOT.glob('*') if p.suffix.lower() in MIME and p.is_file()] + list(ROOT.glob('icons/*'))
    return str(max((p.stat().st_mtime_ns for p in files), default=0))

class Handler(BaseHTTPRequestHandler):
    server_version = 'StrongGym'

    def log_message(self, format, *args):
        # Nunca regista o conteúdo dos pedidos, sessões ou palavras-passe; ignora o /__version (a cada 2,5 s).
        path = urlsplit(self.path).path
        if path != '/__version':
            print(f'{self.log_date_time_string()} {self.command} {path} {args[1] if len(args) > 1 else ""}')

    def do_GET(self):
        self.route()

    def do_POST(self):
        self.route()

    def send(self, status, body, mime='application/json; charset=utf-8', headers=None):
        self.send_response(status)
        self.send_header('Content-Type', mime)
        self.send_header('Content-Length', str(len(body)))
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('X-Frame-Options', 'DENY')
        self.send_header('Referrer-Policy', 'same-origin')
        path = urlsplit(self.path).path
        self.send_header('Cache-Control', 'no-store' if path.startswith('/api/') or path in ('/config.js', '/__version') else 'no-cache')
        for key, value in (headers or {}).items():
            self.send_header(key, value)
        self.end_headers()
        self.wfile.write(body)

    def route(self):
        try:
            path = unquote(urlsplit(self.path).path)
            if path.startswith('/api/'):
                origin = self.headers.get('Origin')
                if origin and urlsplit(origin).netloc != self.headers.get('Host'):
                    raise ApiError('Origem do pedido não autorizada.', 403)
                data = {}
                if self.command == 'POST':
                    if not self.headers.get('Content-Type', '').startswith('application/json'):
                        raise ApiError('Utiliza application/json.', 415)
                    try:
                        length = int(self.headers.get('Content-Length', '0'))
                    except ValueError:
                        raise ApiError('Tamanho do pedido inválido.')
                    if not 0 < length <= 1_000_000:
                        raise ApiError('Pedido vazio ou demasiado grande.', 413)
                    try:
                        data = json.loads(self.rfile.read(length))
                    except (json.JSONDecodeError, UnicodeDecodeError):
                        raise ApiError('JSON inválido.')
                    if not isinstance(data, dict):
                        raise ApiError('O pedido deve ser um objeto JSON.')
                status, result, headers = self.server.app.handle(self.command, path, self.headers, data, client=self.client_address[0])
                self.send(status, encode(result).encode(), headers=headers)
            elif self.command == 'GET' and path == '/config.js':
                self.send(200, b'window.STRONGGYM_DEMO = false;\n', 'text/javascript; charset=utf-8')
            elif self.command == 'GET' and path == '/__version':
                self.send(200, encode({'version': site_version()}).encode())
            elif self.command == 'GET':
                target = public_file(path)
                if target is None:
                    raise ApiError('Ficheiro não encontrado.', 404)
                self.send(200, target.read_bytes(), MIME[target.suffix.lower()])
            else:
                raise ApiError('Método não permitido.', 405)
        except ApiError as error:
            self.send(error.status, encode({'error': str(error)}).encode())
        except Exception:
            import traceback
            traceback.print_exc()
            self.send(500, encode({'error': 'Erro interno. Tenta novamente.'}).encode())

def make_server(app, host='127.0.0.1', port=8000):
    server = ThreadingHTTPServer((host, port), Handler)
    server.app = app
    server.daemon_threads = True
    return server

def main():
    parser = argparse.ArgumentParser(description='StrongGym — servidor Python local')
    parser.add_argument('--host', default='127.0.0.1', help='0.0.0.0 para abrir noutros dispositivos da mesma rede')
    parser.add_argument('--port', type=int, default=8000)
    parser.add_argument('--database', default=str(ROOT / 'stronggym.sqlite3'))
    parser.add_argument('--demo', action='store_true', help='Numa base nova, juntar dados de exemplo (aulas, avisos, CRM, membros fictícios)')
    parser.add_argument('--secure-cookie', action='store_true', help='Cookies Secure; usar apenas por HTTPS')
    args = parser.parse_args()
    app = Application(args.database, args.demo, admin_username=os.environ.get('STRONGGYM_ADMIN_USERNAME'),
                      admin_password=os.environ.get('STRONGGYM_ADMIN_PASSWORD'), secure_cookie=args.secure_cookie)
    server = make_server(app, args.host, args.port)
    print(f'StrongGym disponível em http://127.0.0.1:{args.port} — Ctrl+C para sair.')
    print('Contas dos donos: RodrigoAlmeida e GuilhermeSantos (palavra-passe em PALAVRA-PASSE-DONOS.txt).')
    if args.host not in ('127.0.0.1', 'localhost', '::1'):
        print(f'Atenção: o servidor está aberto a outros dispositivos da rede ({args.host}:{args.port}).')
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()

if __name__ == '__main__':
    main()
