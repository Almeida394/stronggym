-- StrongGym: estrutura da base de dados MySQL (InnoDB, utf8mb4).
-- O backend cria a base de dados e estas tabelas sozinho no primeiro pedido.
-- Também se pode importar à mão no phpMyAdmin (depois de criar a base de dados "stronggym").

CREATE TABLE IF NOT EXISTS settings (
  k VARCHAR(64) NOT NULL PRIMARY KEY,
  v TEXT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Contas. O nome de utilizador não distingue maiúsculas de minúsculas (collation _ci).
-- "data" guarda o perfil (nome, plano, papel...) em JSON, tal como a API o devolve.
CREATE TABLE IF NOT EXISTS users (
  seq BIGINT NOT NULL AUTO_INCREMENT,
  id VARCHAR(40) NOT NULL,
  username VARCHAR(254) NOT NULL,
  password VARCHAR(255) NOT NULL,
  data JSON NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (seq),
  UNIQUE KEY users_id (id),
  UNIQUE KEY users_username (username)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Sessões: guarda-se só o hash SHA-256 do token do cookie.
CREATE TABLE IF NOT EXISTS sessions (
  token_hash CHAR(64) NOT NULL PRIMARY KEY,
  user_id VARCHAR(40) NOT NULL,
  csrf VARCHAR(64) NOT NULL,
  expires INT NOT NULL,
  KEY sessions_expires (expires),
  CONSTRAINT sessions_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Tentativas de login e registos, para limitar abusos por IP.
CREATE TABLE IF NOT EXISTS attempts (
  id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  k VARCHAR(320) NOT NULL,
  at DOUBLE NOT NULL,
  KEY attempts_k (k, at),
  KEY attempts_at (at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Registos simples em JSON: planos, desafios, aulas, avisos, leads, funcionários e turnos.
CREATE TABLE IF NOT EXISTS records (
  seq BIGINT NOT NULL AUTO_INCREMENT,
  kind VARCHAR(30) NOT NULL,
  id VARCHAR(64) NOT NULL,
  data JSON NOT NULL,
  PRIMARY KEY (seq),
  UNIQUE KEY records_kind_id (kind, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS bookings (
  user_id VARCHAR(40) NOT NULL,
  class_id VARCHAR(64) NOT NULL,
  PRIMARY KEY (user_id, class_id),
  KEY bookings_class (class_id),
  CONSTRAINT bookings_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Entradas no ginásio. "active_user" só tem valor enquanto a visita está aberta:
-- o índice único impede duas entradas ativas do mesmo membro.
-- (O MySQL não permite ON DELETE CASCADE numa coluna usada por uma coluna gerada.)
CREATE TABLE IF NOT EXISTS visits (
  id VARCHAR(40) NOT NULL PRIMARY KEY,
  user_id VARCHAR(40) NOT NULL,
  entered VARCHAR(40) NOT NULL,
  exited VARCHAR(40) NULL,
  active_user VARCHAR(40) GENERATED ALWAYS AS (IF(exited IS NULL, user_id, NULL)) STORED,
  UNIQUE KEY visits_one_active (active_user),
  KEY visits_user (user_id, entered),
  CONSTRAINT visits_user FOREIGN KEY (user_id) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Plano de treino atribuído a cada membro.
CREATE TABLE IF NOT EXISTS workouts (
  user_id VARCHAR(40) NOT NULL PRIMARY KEY,
  data JSON NOT NULL,
  CONSTRAINT workouts_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Dias em que o membro concluiu o treino.
CREATE TABLE IF NOT EXISTS completions (
  user_id VARCHAR(40) NOT NULL,
  day CHAR(10) NOT NULL,
  PRIMARY KEY (user_id, day),
  CONSTRAINT completions_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Medições (peso, gordura, cintura): uma por dia e por membro.
CREATE TABLE IF NOT EXISTS progress (
  id VARCHAR(40) NOT NULL PRIMARY KEY,
  user_id VARCHAR(40) NOT NULL,
  day CHAR(10) NOT NULL,
  data JSON NOT NULL,
  UNIQUE KEY progress_user_day (user_id, day),
  CONSTRAINT progress_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS challenge_joins (
  user_id VARCHAR(40) NOT NULL,
  challenge_id VARCHAR(64) NOT NULL,
  PRIMARY KEY (user_id, challenge_id),
  CONSTRAINT challenge_joins_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Prémio de um desafio: no máximo um por membro, desafio e mês.
CREATE TABLE IF NOT EXISTS challenge_rewards (
  user_id VARCHAR(40) NOT NULL,
  challenge_id VARCHAR(64) NOT NULL,
  month CHAR(7) NOT NULL,
  points INT NOT NULL,
  PRIMARY KEY (user_id, challenge_id, month),
  CONSTRAINT challenge_rewards_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS notice_reads (
  user_id VARCHAR(40) NOT NULL,
  notice_id VARCHAR(64) NOT NULL,
  PRIMARY KEY (user_id, notice_id),
  CONSTRAINT notice_reads_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Pedidos de suporte.
CREATE TABLE IF NOT EXISTS tickets (
  seq BIGINT NOT NULL AUTO_INCREMENT,
  id VARCHAR(40) NOT NULL,
  user_id VARCHAR(40) NOT NULL,
  data JSON NOT NULL,
  PRIMARY KEY (seq),
  UNIQUE KEY tickets_id (id),
  CONSTRAINT tickets_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
