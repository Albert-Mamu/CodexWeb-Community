const { createHash } = require('node:crypto')

const DEFAULT_PORTS = {
  mysql: 3306,
  postgres: 5432,
  sqlserver: 1433,
}

const parsePositiveInteger = (name, value, fallback) => {
  if (value === undefined || value === '') return fallback

  const parsed = Number(value)
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`${name} must be a positive integer`)
  }

  return parsed
}

const parseBoolean = (name, value, fallback) => {
  if (value === undefined || value === '') return fallback
  if (value.toLowerCase() === 'true') return true
  if (value.toLowerCase() === 'false') return false
  throw new Error(`${name} must be true or false`)
}

const getDatabaseConfig = (env = process.env) => {
  const client = (env.DB_CLIENT || '').trim().toLowerCase()
  if (!Object.prototype.hasOwnProperty.call(DEFAULT_PORTS, client)) {
    throw new Error('DB_CLIENT must be mysql, postgres, or sqlserver')
  }

  const required = ['DB_HOST', 'DB_NAME', 'DB_USER']
  for (const name of required) {
    if (!env[name]) throw new Error(`${name} is required`)
  }

  const port = parsePositiveInteger('DB_PORT', env.DB_PORT, DEFAULT_PORTS[client])
  if (port > 65535) throw new Error('DB_PORT must be between 1 and 65535')

  return {
    client,
    host: env.DB_HOST,
    port,
    database: env.DB_NAME,
    user: env.DB_USER,
    password: env.DB_PASSWORD || '',
    poolMax: parsePositiveInteger('DB_POOL_MAX', env.DB_POOL_MAX, 10),
    ssl: parseBoolean('DB_SSL', env.DB_SSL, false),
    encrypt: parseBoolean('DB_ENCRYPT', env.DB_ENCRYPT, true),
    trustServerCertificate: parseBoolean(
      'DB_TRUST_SERVER_CERTIFICATE',
      env.DB_TRUST_SERVER_CERTIFICATE,
      false,
    ),
  }
}

const ensureUserSchema = async (client, query, createUsersStatement) => {
  await query(createUsersStatement)

  const columnRows =
    client === 'mysql'
      ? await query('SHOW COLUMNS FROM codexweb_users')
      : client === 'postgres'
        ? await query(
            `SELECT column_name FROM information_schema.columns
             WHERE table_schema = CURRENT_SCHEMA() AND table_name = 'codexweb_users'`,
          )
        : await query(
            `SELECT name AS column_name FROM sys.columns
             WHERE object_id = OBJECT_ID(N'codexweb_users')`,
          )
  const columns = new Set(
    columnRows.map((row) => String(row.Field || row.column_name || '').toLowerCase()),
  )

  const requiredColumns = ['id', 'name', 'email', 'password_hash']
  const missingRequired = requiredColumns.filter((column) => !columns.has(column))
  if (missingRequired.length > 0) {
    throw new Error(`codexweb_users is missing required columns: ${missingRequired.join(', ')}.`)
  }

  const extraColumns = {
    full_name: {
      mysql: 'VARCHAR(100) NULL',
      postgres: 'VARCHAR(100) NULL',
      sqlserver: 'NVARCHAR(100) NULL',
    },
    username: {
      mysql: 'VARCHAR(191) NULL',
      postgres: 'VARCHAR(191) NULL',
      sqlserver: 'NVARCHAR(191) NULL',
    },
    google_sub: {
      mysql: 'VARCHAR(255) NULL',
      postgres: 'VARCHAR(255) NULL',
      sqlserver: 'NVARCHAR(255) NULL',
    },
    gender: {
      mysql: 'VARCHAR(30) NULL',
      postgres: 'VARCHAR(30) NULL',
      sqlserver: 'NVARCHAR(30) NULL',
    },
    phone_number: {
      mysql: 'VARCHAR(30) NULL',
      postgres: 'VARCHAR(30) NULL',
      sqlserver: 'NVARCHAR(30) NULL',
    },
    address: {
      mysql: 'VARCHAR(500) NULL',
      postgres: 'VARCHAR(500) NULL',
      sqlserver: 'NVARCHAR(500) NULL',
    },
    profile_photo_data: {
      mysql: 'LONGTEXT NULL',
      postgres: 'TEXT NULL',
      sqlserver: 'NVARCHAR(MAX) NULL',
    },
    profile_photo_mime: {
      mysql: 'VARCHAR(30) NULL',
      postgres: 'VARCHAR(30) NULL',
      sqlserver: 'VARCHAR(30) NULL',
    },
    active: {
      mysql: 'TINYINT(1) NULL',
      postgres: 'BOOLEAN NULL',
      sqlserver: 'BIT NULL',
    },
    role: {
      mysql: 'VARCHAR(20) NULL',
      postgres: 'VARCHAR(20) NULL',
      sqlserver: 'VARCHAR(20) NULL',
    },
  }

  for (const [column, types] of Object.entries(extraColumns)) {
    if (columns.has(column)) continue
    const columnKeyword = client === 'sqlserver' ? '' : 'COLUMN '
    await query(`ALTER TABLE codexweb_users ADD ${columnKeyword}${column} ${types[client]}`)
  }

  await query(
    `UPDATE codexweb_users
     SET full_name = COALESCE(NULLIF(full_name, ''), NULLIF(name, ''), NULLIF(email, ''), 'User')
     WHERE full_name IS NULL OR full_name = ''`,
  )

  const missingUsernames = await query(
    `SELECT id, email FROM codexweb_users WHERE username IS NULL OR username = ''`,
  )
  for (const user of missingUsernames) {
    const emailPrefix = String(user.email || 'user')
      .split('@')[0]
      .toLowerCase()
      .replace(/[^a-z0-9._-]/g, '')
    const base = emailPrefix.slice(0, 21) || 'user'
    const suffix = createHash('sha256').update(String(user.id)).digest('hex').slice(0, 10)
    await query('UPDATE codexweb_users SET username = ? WHERE id = ?', [
      `${base}_${suffix}`,
      user.id,
    ])
  }

  await query('UPDATE codexweb_users SET active = ? WHERE active IS NULL', [true])
  await query("UPDATE codexweb_users SET role = 'User' WHERE role IS NULL OR role = ''")

  const indexes =
    client === 'mysql'
      ? await query('SHOW INDEX FROM codexweb_users')
      : client === 'postgres'
        ? await query(
            `SELECT indexname FROM pg_indexes
             WHERE schemaname = CURRENT_SCHEMA() AND tablename = 'codexweb_users'`,
          )
        : await query(
            `SELECT name AS index_name FROM sys.indexes
             WHERE object_id = OBJECT_ID(N'codexweb_users')`,
          )
  const usernameIndexExists = indexes.some(
    (index) =>
      String(index.Key_name || index.indexname || index.index_name || '').toLowerCase() ===
      'uq_codexweb_users_username',
  )
  if (!usernameIndexExists) {
    await query('CREATE UNIQUE INDEX uq_codexweb_users_username ON codexweb_users (username)')
  }
  const googleSubIndexExists = indexes.some(
    (index) =>
      String(index.Key_name || index.indexname || index.index_name || '').toLowerCase() ===
      'uq_codexweb_users_google_sub',
  )
  if (!googleSubIndexExists) {
    await query(
      client === 'sqlserver'
        ? 'CREATE UNIQUE INDEX uq_codexweb_users_google_sub ON codexweb_users (google_sub) WHERE google_sub IS NOT NULL'
        : 'CREATE UNIQUE INDEX uq_codexweb_users_google_sub ON codexweb_users (google_sub)',
    )
  }

  if (client === 'mysql') {
    await query(`
      ALTER TABLE codexweb_users
        MODIFY COLUMN full_name VARCHAR(100) NOT NULL,
        MODIFY COLUMN username VARCHAR(191) NOT NULL,
        MODIFY COLUMN active TINYINT(1) NOT NULL DEFAULT 1,
        MODIFY COLUMN role VARCHAR(20) NOT NULL DEFAULT 'User'
    `)
  } else if (client === 'postgres') {
    await query(`
      ALTER TABLE codexweb_users
        ALTER COLUMN full_name SET NOT NULL,
        ALTER COLUMN username SET NOT NULL,
        ALTER COLUMN active SET DEFAULT TRUE,
        ALTER COLUMN active SET NOT NULL,
        ALTER COLUMN role SET DEFAULT 'User',
        ALTER COLUMN role SET NOT NULL
    `)
  } else {
    await query('ALTER TABLE codexweb_users ALTER COLUMN full_name NVARCHAR(100) NOT NULL')
    await query('ALTER TABLE codexweb_users ALTER COLUMN username NVARCHAR(191) NOT NULL')
    await query('ALTER TABLE codexweb_users ALTER COLUMN active BIT NOT NULL')
    await query('ALTER TABLE codexweb_users ALTER COLUMN role VARCHAR(20) NOT NULL')
    await query(`
      IF NOT EXISTS (
        SELECT 1 FROM sys.default_constraints dc
        INNER JOIN sys.columns c ON c.default_object_id = dc.object_id
        WHERE dc.parent_object_id = OBJECT_ID(N'codexweb_users') AND c.name = 'active'
      )
      ALTER TABLE codexweb_users ADD CONSTRAINT df_codexweb_users_active DEFAULT (1) FOR active
    `)
    await query(`
      IF NOT EXISTS (
        SELECT 1 FROM sys.default_constraints dc
        INNER JOIN sys.columns c ON c.default_object_id = dc.object_id
        WHERE dc.parent_object_id = OBJECT_ID(N'codexweb_users') AND c.name = 'role'
      )
      ALTER TABLE codexweb_users ADD CONSTRAINT df_codexweb_users_role DEFAULT ('User') FOR role
    `)
  }
}

const ensureDatabaseExists = async (config) => {
  if (config.client === 'mysql') {
    const mysql = require('mysql2/promise')
    const pool = mysql.createPool({
      host: config.host,
      port: config.port,
      user: config.user,
      password: config.password,
      waitForConnections: true,
      connectionLimit: 1,
      ...(config.ssl ? { ssl: { rejectUnauthorized: true } } : {}),
    })
    try {
      const databaseName = config.database.replace(/`/g, '``')
      const [databases] = await pool.query(
        'SELECT SCHEMA_NAME FROM INFORMATION_SCHEMA.SCHEMATA WHERE SCHEMA_NAME = ?',
        [config.database],
      )
      if (databases.length === 0) {
        await pool.query(`CREATE DATABASE \`${databaseName}\` CHARACTER SET utf8mb4`)
      }
    } finally {
      await pool.end()
    }
    return
  }

  if (config.client === 'postgres') {
    const { Pool } = require('pg')
    const pool = new Pool({
      host: config.host,
      port: config.port,
      user: config.user,
      password: config.password,
      database: 'postgres',
      max: 1,
      ...(config.ssl ? { ssl: { rejectUnauthorized: true } } : {}),
    })
    try {
      const existing = await pool.query('SELECT 1 FROM pg_database WHERE datname = $1', [
        config.database,
      ])
      if (existing.rowCount === 0) {
        const databaseName = config.database.replace(/"/g, '""')
        try {
          await pool.query(`CREATE DATABASE "${databaseName}"`)
        } catch (error) {
          if (error.code !== '42P04') throw error
        }
      }
    } finally {
      await pool.end()
    }
    return
  }

  const sql = require('mssql')
  const pool = new sql.ConnectionPool({
    server: config.host,
    port: config.port,
    user: config.user,
    password: config.password,
    database: 'master',
    pool: { max: 1, min: 0, idleTimeoutMillis: 30000 },
    options: {
      encrypt: config.encrypt,
      trustServerCertificate: config.trustServerCertificate,
    },
  })
  try {
    await pool.connect()
    await pool.request().input('databaseName', sql.NVarChar, config.database).query(`
        IF DB_ID(@databaseName) IS NULL
        BEGIN
          DECLARE @createDatabase NVARCHAR(MAX) =
            N'CREATE DATABASE ' + QUOTENAME(@databaseName)
          EXEC(@createDatabase)
        END
      `)
  } catch (error) {
    if (error.number !== 1801) throw error
  } finally {
    if (pool.connected) await pool.close()
  }
}

const createContentSchema = async (client, query) => {
  const schemas = {
    mysql: {
      string: 'VARCHAR',
      longText: 'LONGTEXT',
      boolean: 'TINYINT(1) NOT NULL DEFAULT 0',
      timestamp: 'TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP',
      publishedTimestamp: 'TIMESTAMP',
      currentTimestamp: 'CURRENT_TIMESTAMP',
      suffix: ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4',
      ifMissing: 'CREATE TABLE IF NOT EXISTS',
    },
    postgres: {
      string: 'VARCHAR',
      longText: 'TEXT',
      boolean: 'BOOLEAN NOT NULL DEFAULT FALSE',
      timestamp: 'TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP',
      publishedTimestamp: 'TIMESTAMPTZ',
      currentTimestamp: 'CURRENT_TIMESTAMP',
      suffix: '',
      ifMissing: 'CREATE TABLE IF NOT EXISTS',
    },
    sqlserver: {
      string: 'NVARCHAR',
      longText: 'NVARCHAR(MAX)',
      boolean: 'BIT NOT NULL DEFAULT 0',
      timestamp: 'DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()',
      publishedTimestamp: 'DATETIME2',
      currentTimestamp: 'SYSUTCDATETIME()',
      suffix: '',
      ifMissing: null,
    },
  }
  const schema = schemas[client]
  const createTable = async (name, columns) => {
    if (client === 'sqlserver') {
      await query(`
        IF OBJECT_ID(N'${name}', N'U') IS NULL
        BEGIN
          CREATE TABLE ${name} (${columns})
        END
      `)
      return
    }
    await query(`${schema.ifMissing} ${name} (${columns})${schema.suffix}`)
  }

  await createTable(
    'codexweb_categories',
    `id VARCHAR(36) NOT NULL PRIMARY KEY,
     name ${schema.string}(100) NOT NULL,
     slug VARCHAR(191) NOT NULL UNIQUE,
     created_at ${schema.timestamp}`,
  )
  await createTable(
    'codexweb_media',
    `id VARCHAR(36) NOT NULL PRIMARY KEY,
     author_id VARCHAR(36) NOT NULL,
     file_name ${schema.string}(255) NOT NULL,
     mime_type VARCHAR(30) NOT NULL,
     data ${schema.longText} NOT NULL,
     alt_text ${schema.string}(255) NULL,
     title ${schema.string}(255) NULL,
     description ${schema.longText} NULL,
     created_at ${schema.timestamp},
     CONSTRAINT fk_codexweb_media_author
       FOREIGN KEY (author_id) REFERENCES codexweb_users(id) ON DELETE CASCADE`,
  )
  const mediaColumns =
    client === 'mysql'
      ? await query('SHOW COLUMNS FROM codexweb_media')
      : client === 'postgres'
        ? await query(
            `SELECT column_name FROM information_schema.columns
             WHERE table_schema = CURRENT_SCHEMA() AND table_name = 'codexweb_media'`,
          )
        : await query(`SELECT name FROM sys.columns WHERE object_id = OBJECT_ID(N'codexweb_media')`)
  const existingMediaColumns = new Set(
    mediaColumns.map((column) =>
      String(column.Field || column.column_name || column.name || '').toLowerCase(),
    ),
  )
  if (!existingMediaColumns.has('title')) {
    await query(`ALTER TABLE codexweb_media ADD title ${schema.string}(255) NULL`)
  }
  if (!existingMediaColumns.has('description')) {
    await query(`ALTER TABLE codexweb_media ADD description ${schema.longText} NULL`)
  }
  await createTable(
    'codexweb_content',
    `id VARCHAR(36) NOT NULL PRIMARY KEY,
     author_id VARCHAR(36) NOT NULL,
     type VARCHAR(10) NOT NULL,
     title ${schema.string}(255) NOT NULL,
     slug VARCHAR(191) NOT NULL,
     body ${schema.longText} NOT NULL,
     status VARCHAR(10) NOT NULL,
     published_at ${schema.publishedTimestamp} NULL,
     seo_title ${schema.string}(255) NULL,
     seo_description ${schema.string}(320) NULL,
     featured_media_id VARCHAR(36) NULL,
     parent_id VARCHAR(36) NULL,
     menu_location VARCHAR(10) NULL,
     created_at ${schema.timestamp},
     updated_at ${schema.timestamp},
     CONSTRAINT uq_codexweb_content_type_slug UNIQUE (type, slug),
     CONSTRAINT fk_codexweb_content_author
       FOREIGN KEY (author_id) REFERENCES codexweb_users(id) ON DELETE CASCADE`,
  )
  const contentColumns =
    client === 'mysql'
      ? await query('SHOW COLUMNS FROM codexweb_content')
      : client === 'postgres'
        ? await query(
            `SELECT column_name FROM information_schema.columns
             WHERE table_schema = CURRENT_SCHEMA() AND table_name = 'codexweb_content'`,
          )
        : await query(
            `SELECT name FROM sys.columns WHERE object_id = OBJECT_ID(N'codexweb_content')`,
          )
  const existingContentColumns = new Set(
    contentColumns.map((column) =>
      String(column.Field || column.column_name || column.name || '').toLowerCase(),
    ),
  )
  if (!existingContentColumns.has('parent_id')) {
    await query('ALTER TABLE codexweb_content ADD parent_id VARCHAR(36) NULL')
  }
  if (!existingContentColumns.has('menu_location')) {
    await query('ALTER TABLE codexweb_content ADD menu_location VARCHAR(10) NULL')
  }
  if (!existingContentColumns.has('published_at')) {
    await query(`ALTER TABLE codexweb_content ADD published_at ${schema.publishedTimestamp} NULL`)
  }
  await query(
    `UPDATE codexweb_content
     SET published_at = created_at
     WHERE status = 'published' AND published_at IS NULL`,
  )
  await createTable(
    'codexweb_comments',
    `id VARCHAR(36) NOT NULL PRIMARY KEY,
     post_id VARCHAR(36) NOT NULL,
     author_id VARCHAR(36) NOT NULL,
     author_name ${schema.string}(100) NOT NULL,
     body ${schema.longText} NOT NULL,
     created_at ${schema.timestamp},
     updated_at ${schema.timestamp},
     CONSTRAINT fk_codexweb_comments_post
       FOREIGN KEY (post_id) REFERENCES codexweb_content(id) ON DELETE CASCADE`,
  )
  await createTable(
    'codexweb_content_categories',
    `content_id VARCHAR(36) NOT NULL,
     category_id VARCHAR(36) NOT NULL,
     PRIMARY KEY (content_id, category_id),
     CONSTRAINT fk_codexweb_content_categories_content
       FOREIGN KEY (content_id) REFERENCES codexweb_content(id) ON DELETE CASCADE,
     CONSTRAINT fk_codexweb_content_categories_category
       FOREIGN KEY (category_id) REFERENCES codexweb_categories(id) ON DELETE CASCADE`,
  )
  await createTable(
    'codexweb_site_settings',
    `setting_key VARCHAR(100) NOT NULL PRIMARY KEY,
     setting_value ${schema.longText} NOT NULL,
     updated_at ${schema.timestamp}`,
  )
  await createTable(
    'codexweb_login_attempts',
    `ip_address VARCHAR(45) NOT NULL PRIMARY KEY,
     failed_attempts INTEGER NOT NULL,
     window_started_at BIGINT NOT NULL`,
  )
  await createTable(
    'codexweb_ip_blocks',
    `ip_address VARCHAR(45) NOT NULL PRIMARY KEY,
     is_permanent ${schema.boolean},
     expires_at BIGINT NULL,
     created_at ${schema.timestamp}`,
  )
}

const createDatabaseClient = (config) => {
  let query
  let initialize
  let ping
  let close

  if (config.client === 'mysql') {
    const mysql = require('mysql2/promise')
    const pool = mysql.createPool({
      host: config.host,
      port: config.port,
      user: config.user,
      password: config.password,
      database: config.database,
      waitForConnections: true,
      connectionLimit: config.poolMax,
      queueLimit: 0,
      ...(config.ssl ? { ssl: { rejectUnauthorized: true } } : {}),
    })

    query = async (statement, values = []) => {
      const [rows] =
        values.length > 0 ? await pool.execute(statement, values) : await pool.query(statement)
      return rows
    }
    initialize = async () => {
      await ensureDatabaseExists(config)
      await ensureUserSchema(
        'mysql',
        query,
        `
          CREATE TABLE IF NOT EXISTS codexweb_users (
            id VARCHAR(36) NOT NULL PRIMARY KEY,
            name VARCHAR(100) NOT NULL,
            full_name VARCHAR(100) NOT NULL,
            username VARCHAR(191) NOT NULL,
            email VARCHAR(191) NOT NULL UNIQUE,
            google_sub VARCHAR(255) NULL,
            gender VARCHAR(30) NULL,
            phone_number VARCHAR(30) NULL,
            address VARCHAR(500) NULL,
            profile_photo_data LONGTEXT NULL,
            profile_photo_mime VARCHAR(30) NULL,
            password_hash VARCHAR(255) NOT NULL,
            active TINYINT(1) NOT NULL DEFAULT 1,
            role VARCHAR(20) NOT NULL DEFAULT 'User',
            created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            CONSTRAINT uq_codexweb_users_username UNIQUE (username)
          ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        `,
      )
      await query(`
        CREATE TABLE IF NOT EXISTS codexweb_sessions (
          token_hash CHAR(64) NOT NULL PRIMARY KEY,
          user_id VARCHAR(36) NOT NULL,
          expires_at BIGINT NOT NULL,
          CONSTRAINT fk_codexweb_sessions_user
            FOREIGN KEY (user_id) REFERENCES codexweb_users(id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
      `)
      await createContentSchema('mysql', query)
    }
    ping = () => query('SELECT 1')
    close = () => pool.end()
  } else if (config.client === 'postgres') {
    const { Pool } = require('pg')
    const pool = new Pool({
      host: config.host,
      port: config.port,
      user: config.user,
      password: config.password,
      database: config.database,
      max: config.poolMax,
      ...(config.ssl ? { ssl: { rejectUnauthorized: true } } : {}),
    })

    query = async (statement, values = []) => {
      let index = 0
      const sqlStatement = statement.replace(/\?/g, () => `$${++index}`)
      return (await pool.query(sqlStatement, values)).rows
    }
    initialize = async () => {
      await ensureDatabaseExists(config)
      await ensureUserSchema(
        'postgres',
        query,
        `
          CREATE TABLE IF NOT EXISTS codexweb_users (
            id VARCHAR(36) PRIMARY KEY,
            name VARCHAR(100) NOT NULL,
            full_name VARCHAR(100) NOT NULL,
            username VARCHAR(191) NOT NULL,
            email VARCHAR(191) NOT NULL UNIQUE,
            google_sub VARCHAR(255) NULL,
            gender VARCHAR(30) NULL,
            phone_number VARCHAR(30) NULL,
            address VARCHAR(500) NULL,
            profile_photo_data TEXT NULL,
            profile_photo_mime VARCHAR(30) NULL,
            password_hash VARCHAR(255) NOT NULL,
            active BOOLEAN NOT NULL DEFAULT TRUE,
            role VARCHAR(20) NOT NULL DEFAULT 'User',
            created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
            CONSTRAINT uq_codexweb_users_username UNIQUE (username)
          )
        `,
      )
      await query(`
        CREATE TABLE IF NOT EXISTS codexweb_sessions (
          token_hash CHAR(64) PRIMARY KEY,
          user_id VARCHAR(36) NOT NULL
            REFERENCES codexweb_users(id) ON DELETE CASCADE,
          expires_at BIGINT NOT NULL
        )
      `)
      await createContentSchema('postgres', query)
    }
    ping = () => query('SELECT 1')
    close = () => pool.end()
  } else {
    const sql = require('mssql')
    const pool = new sql.ConnectionPool({
      server: config.host,
      port: config.port,
      user: config.user,
      password: config.password,
      database: config.database,
      pool: {
        max: config.poolMax,
        min: 0,
        idleTimeoutMillis: 30000,
      },
      options: {
        encrypt: config.encrypt,
        trustServerCertificate: config.trustServerCertificate,
      },
    })

    query = async (statement, values = []) => {
      let index = 0
      const sqlStatement = statement.replace(/\?/g, () => `@p${index++}`)
      const request = pool.request()
      values.forEach((value, valueIndex) => request.input(`p${valueIndex}`, value))
      return (await request.query(sqlStatement)).recordset || []
    }
    initialize = async () => {
      await ensureDatabaseExists(config)
      await ensureUserSchema(
        'sqlserver',
        query,
        `
          IF OBJECT_ID(N'codexweb_users', N'U') IS NULL
          BEGIN
            CREATE TABLE codexweb_users (
              id VARCHAR(36) NOT NULL PRIMARY KEY,
              name NVARCHAR(100) NOT NULL,
              full_name NVARCHAR(100) NOT NULL,
              username NVARCHAR(191) NOT NULL,
              email NVARCHAR(191) NOT NULL UNIQUE,
              google_sub NVARCHAR(255) NULL,
              gender NVARCHAR(30) NULL,
              phone_number NVARCHAR(30) NULL,
              address NVARCHAR(500) NULL,
              profile_photo_data NVARCHAR(MAX) NULL,
              profile_photo_mime VARCHAR(30) NULL,
              password_hash VARCHAR(255) NOT NULL,
              active BIT NOT NULL DEFAULT 1,
              role VARCHAR(20) NOT NULL DEFAULT 'User',
              created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
              CONSTRAINT uq_codexweb_users_username UNIQUE (username)
            )
          END
        `,
      )
      await query(`
        IF OBJECT_ID(N'codexweb_sessions', N'U') IS NULL
        BEGIN
          CREATE TABLE codexweb_sessions (
            token_hash CHAR(64) NOT NULL PRIMARY KEY,
            user_id VARCHAR(36) NOT NULL,
            expires_at BIGINT NOT NULL,
            CONSTRAINT fk_codexweb_sessions_user
              FOREIGN KEY (user_id) REFERENCES codexweb_users(id) ON DELETE CASCADE
          )
        END
      `)
      await createContentSchema('sqlserver', query)
    }
    ping = async () => {
      if (!pool.connected) await pool.connect()
      return query('SELECT 1 AS connected')
    }
    close = () => (pool.connected ? pool.close() : Promise.resolve())
  }

  return {
    initialize,
    ping,
    close,
    async createUser({
      id,
      name,
      fullName,
      username,
      email,
      googleSub,
      gender,
      phoneNumber,
      address,
      passwordHash,
      active,
      role,
    }) {
      await query(
        `INSERT INTO codexweb_users
          (id, name, full_name, username, email, google_sub, gender, phone_number, address, password_hash, active, role)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          name,
          fullName,
          username,
          email,
          googleSub || null,
          gender,
          phoneNumber,
          address,
          passwordHash,
          active,
          role,
        ],
      )
    },
    async findUserByIdentifier(identifier) {
      const rows = await query(
        `SELECT id, full_name, username, email, google_sub, gender, phone_number, address,
                password_hash, active, role
         FROM codexweb_users WHERE username = ? OR email = ?`,
        [identifier, identifier],
      )
      return rows[0] || null
    },
    async listManagedUsers({ offset, limit }) {
      const users =
        config.client === 'sqlserver'
          ? await query(
              `SELECT id, full_name, username, email, gender, phone_number, address, active, role
               FROM codexweb_users
               ORDER BY full_name, id
               OFFSET ? ROWS FETCH NEXT ? ROWS ONLY`,
              [offset, limit],
            )
          : await query(
              `SELECT id, full_name, username, email, gender, phone_number, address, active, role
               FROM codexweb_users
               ORDER BY full_name, id
               LIMIT ? OFFSET ?`,
              [limit, offset],
            )
      const countRows = await query('SELECT COUNT(*) AS total FROM codexweb_users')
      return { users, total: Number(countRows[0].total) }
    },
    async getDashboardCounts({ authorId, includeUsers = false } = {}) {
      const articleValues = authorId ? [authorId] : []
      const articles = await query(
        `SELECT COUNT(*) AS total FROM codexweb_content
         WHERE type = 'post' AND status = 'published'${authorId ? ' AND author_id = ?' : ''}`,
        articleValues,
      )
      const counts = { publishedArticles: Number(articles[0].total) }
      if (includeUsers) {
        const users = await query('SELECT COUNT(*) AS total FROM codexweb_users')
        counts.registeredUsers = Number(users[0].total)
      }
      return counts
    },
    async findManagedUserById(userId) {
      const rows = await query(
        `SELECT id, full_name, username, email, gender, phone_number, address, active, role
         FROM codexweb_users WHERE id = ?`,
        [userId],
      )
      return rows[0] || null
    },
    async updateManagedUser({
      userId,
      fullName,
      username,
      email,
      gender,
      phoneNumber,
      address,
      active,
      role,
    }) {
      await query(
        `UPDATE codexweb_users
         SET name = ?, full_name = ?, username = ?, email = ?, gender = ?,
             phone_number = ?, address = ?, active = ?, role = ?
         WHERE id = ?`,
        [fullName, fullName, username, email, gender, phoneNumber, address, active, role, userId],
      )
    },
    async deleteManagedUser(userId) {
      await query('DELETE FROM codexweb_users WHERE id = ?', [userId])
    },
    async findUserByGoogleSub(googleSub) {
      const rows = await query(
        `SELECT id, full_name, username, email, google_sub, gender, phone_number, address,
                password_hash, active, role
         FROM codexweb_users WHERE google_sub = ?`,
        [googleSub],
      )
      return rows[0] || null
    },
    async updateUserGoogleSub(userId, googleSub) {
      await query('UPDATE codexweb_users SET google_sub = ? WHERE id = ?', [googleSub, userId])
    },
    async createSession({ tokenHash, userId, expiresAt }) {
      await query(
        'INSERT INTO codexweb_sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)',
        [tokenHash, userId, expiresAt],
      )
    },
    async findSession(tokenHash) {
      const rows = await query(
        `SELECT s.expires_at, u.id, u.full_name, u.username, u.email, u.gender,
                u.phone_number, u.address, u.active, u.role,
                CASE WHEN u.profile_photo_data IS NULL THEN 0 ELSE 1 END AS has_photo
         FROM codexweb_sessions s
         INNER JOIN codexweb_users u ON u.id = s.user_id
         WHERE s.token_hash = ?`,
        [tokenHash],
      )
      return rows[0] || null
    },
    async findUserProfilePhoto(userId) {
      const rows = await query(
        `SELECT profile_photo_data, profile_photo_mime
         FROM codexweb_users WHERE id = ?`,
        [userId],
      )
      return rows[0] || null
    },
    async updateUserProfile({
      userId,
      fullName,
      username,
      email,
      gender,
      phoneNumber,
      address,
      photoData,
      photoMimeType,
    }) {
      const photoValues = photoData === undefined ? [] : [photoData, photoMimeType]
      const photoColumns =
        photoData === undefined ? '' : ', profile_photo_data = ?, profile_photo_mime = ?'
      await query(
        `UPDATE codexweb_users
         SET name = ?, full_name = ?, username = ?, email = ?, gender = ?,
             phone_number = ?, address = ?${photoColumns}
         WHERE id = ?`,
        [fullName, fullName, username, email, gender, phoneNumber, address, ...photoValues, userId],
      )
    },
    async findUserPasswordHash(userId) {
      const rows = await query('SELECT password_hash FROM codexweb_users WHERE id = ?', [userId])
      return rows[0] || null
    },
    async updateUserPassword(userId, passwordHash) {
      await query('UPDATE codexweb_users SET password_hash = ? WHERE id = ?', [
        passwordHash,
        userId,
      ])
    },
    async deleteSession(tokenHash) {
      await query('DELETE FROM codexweb_sessions WHERE token_hash = ?', [tokenHash])
    },
    async deleteUserSessionsExcept(userId, tokenHash) {
      await query('DELETE FROM codexweb_sessions WHERE user_id = ? AND token_hash <> ?', [
        userId,
        tokenHash,
      ])
    },
    async deleteUserSessions(userId) {
      await query('DELETE FROM codexweb_sessions WHERE user_id = ?', [userId])
    },
    async listContent({ type, search = '', authorId, publishedOnly = false }) {
      const filters = ['type = ?']
      const values = [type]
      if (publishedOnly) {
        filters.push("status = 'published'")
      }
      if (authorId) {
        filters.push('author_id = ?')
        values.push(authorId)
      }
      if (search) {
        filters.push('(title LIKE ? OR slug LIKE ? OR body LIKE ?)')
        values.push(`%${search}%`, `%${search}%`, `%${search}%`)
      }
      const content = await query(
        `SELECT id, author_id, type, title, slug, body, status, published_at, seo_title, seo_description,
                featured_media_id, parent_id, menu_location, created_at, updated_at
         FROM codexweb_content
         WHERE ${filters.join(' AND ')}
         ORDER BY updated_at DESC, title ASC`,
        values,
      )
      if (content.length === 0) return content
      const categoryIdsByContent = new Map()
      for (let offset = 0; offset < content.length; offset += 500) {
        const contentBatch = content.slice(offset, offset + 500)
        const placeholders = contentBatch.map(() => '?').join(', ')
        const categories = await query(
          `SELECT content_id, category_id FROM codexweb_content_categories
           WHERE content_id IN (${placeholders})`,
          contentBatch.map((item) => item.id),
        )
        for (const category of categories) {
          const categoryIds = categoryIdsByContent.get(category.content_id) || []
          categoryIds.push(category.category_id)
          categoryIdsByContent.set(category.content_id, categoryIds)
        }
      }
      return content.map((item) => ({
        ...item,
        category_ids: categoryIdsByContent.get(item.id) || [],
      }))
    },
    async findPublishedContentBySlug(type, slug) {
      const rows = await query(
        `SELECT c.id, c.author_id, c.type, c.title, c.slug, c.body, c.status, c.published_at,
                c.seo_title, c.seo_description, c.featured_media_id, c.parent_id, c.menu_location,
                c.created_at, c.updated_at, u.full_name AS author_name
         FROM codexweb_content c
         LEFT JOIN codexweb_users u ON u.id = c.author_id
         WHERE c.type = ? AND c.slug = ? AND c.status = 'published'`,
        [type, slug],
      )
      if (!rows[0]) return null
      const categories = await query(
        'SELECT category_id FROM codexweb_content_categories WHERE content_id = ?',
        [rows[0].id],
      )
      return { ...rows[0], category_ids: categories.map((category) => category.category_id) }
    },
    async findPublicMediaById(mediaId) {
      const rows = await query(
        `SELECT m.id, m.file_name, m.mime_type, m.data, m.alt_text
         FROM codexweb_media m
         WHERE m.id = ? AND EXISTS (
           SELECT 1 FROM codexweb_content c
           WHERE c.status = 'published'
             AND (c.featured_media_id = m.id OR c.body LIKE ?)
         )`,
        [mediaId, `%/api/media/${mediaId}/file%`],
      )
      return rows[0] || null
    },
    async getFrontPageSettings() {
      const rows = await query(
        'SELECT setting_value FROM codexweb_site_settings WHERE setting_key = ?',
        ['front-page'],
      )
      return rows[0] ? JSON.parse(rows[0].setting_value) : null
    },
    async getSiteSettings() {
      const rows = await query(
        'SELECT setting_value FROM codexweb_site_settings WHERE setting_key = ?',
        ['site'],
      )
      return rows[0] ? JSON.parse(rows[0].setting_value) : null
    },
    async findSiteSettingsMediaById(mediaId) {
      const settings = await this.getSiteSettings()
      if (settings?.logoMediaId !== mediaId && settings?.faviconMediaId !== mediaId) return null
      return this.findMediaById(mediaId)
    },
    async saveSiteSettings(settings) {
      const settingValue = JSON.stringify(settings)
      const existing = await query(
        'SELECT setting_key FROM codexweb_site_settings WHERE setting_key = ?',
        ['site'],
      )
      if (existing.length > 0) {
        await query('UPDATE codexweb_site_settings SET setting_value = ? WHERE setting_key = ?', [
          settingValue,
          'site',
        ])
        return
      }

      try {
        await query(
          'INSERT INTO codexweb_site_settings (setting_key, setting_value) VALUES (?, ?)',
          ['site', settingValue],
        )
      } catch (error) {
        if (!isDuplicateEntryError(error)) throw error
        await query('UPDATE codexweb_site_settings SET setting_value = ? WHERE setting_key = ?', [
          settingValue,
          'site',
        ])
      }
    },
    async saveFrontPageSettings(settings) {
      const settingValue = JSON.stringify(settings)
      const existing = await query(
        'SELECT setting_key FROM codexweb_site_settings WHERE setting_key = ?',
        ['front-page'],
      )
      if (existing.length > 0) {
        await query('UPDATE codexweb_site_settings SET setting_value = ? WHERE setting_key = ?', [
          settingValue,
          'front-page',
        ])
        return
      }

      try {
        await query(
          'INSERT INTO codexweb_site_settings (setting_key, setting_value) VALUES (?, ?)',
          ['front-page', settingValue],
        )
      } catch (error) {
        if (!isDuplicateEntryError(error)) throw error
        await query('UPDATE codexweb_site_settings SET setting_value = ? WHERE setting_key = ?', [
          settingValue,
          'front-page',
        ])
      }
    },
    async findFrontPageMediaById(mediaId) {
      const settings = await this.getFrontPageSettings()
      const isPublished =
        settings?.imageMediaId === mediaId ||
        settings?.slides?.some((slide) => slide.imageMediaId === mediaId)
      if (!isPublished) return null
      return this.findMediaById(mediaId)
    },
    async findContentById(contentId) {
      const rows = await query(
        `SELECT id, author_id, type, title, slug, body, status, published_at, seo_title, seo_description,
                featured_media_id, parent_id, menu_location, created_at, updated_at
         FROM codexweb_content WHERE id = ?`,
        [contentId],
      )
      if (!rows[0]) return null
      const categories = await query(
        'SELECT category_id FROM codexweb_content_categories WHERE content_id = ?',
        [contentId],
      )
      return { ...rows[0], category_ids: categories.map((category) => category.category_id) }
    },
    async createContent(content) {
      await query(
        `INSERT INTO codexweb_content
          (id, author_id, type, title, slug, body, status, published_at, seo_title, seo_description,
           featured_media_id, parent_id, menu_location)
         VALUES (?, ?, ?, ?, ?, ?, ?, CASE WHEN ? = 'published' THEN ${schema.currentTimestamp} ELSE NULL END,
                 ?, ?, ?, ?, ?)`,
        [
          content.id,
          content.authorId,
          content.type,
          content.title,
          content.slug,
          content.body,
          content.status,
          content.status,
          content.seoTitle || null,
          content.seoDescription || null,
          content.featuredMediaId || null,
          content.parentId || null,
          content.menuLocation || 'header',
        ],
      )
      for (const categoryId of content.categoryIds) {
        await query(
          'INSERT INTO codexweb_content_categories (content_id, category_id) VALUES (?, ?)',
          [content.id, categoryId],
        )
      }
    },
    async updateContent(content) {
      await query(
        `UPDATE codexweb_content
         SET type = ?, title = ?, slug = ?, body = ?,
             published_at = CASE
               WHEN status <> 'published' AND ? = 'published' THEN ${schema.currentTimestamp}
               WHEN ? = 'draft' THEN NULL
               ELSE published_at
             END,
             status = ?, seo_title = ?,
             seo_description = ?, featured_media_id = ?, parent_id = ?, menu_location = ?,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`,
        [
          content.type,
          content.title,
          content.slug,
          content.body,
          content.status,
          content.status,
          content.status,
          content.seoTitle || null,
          content.seoDescription || null,
          content.featuredMediaId || null,
          content.parentId || null,
          content.menuLocation || 'header',
          content.id,
        ],
      )
      await query('DELETE FROM codexweb_content_categories WHERE content_id = ?', [content.id])
      for (const categoryId of content.categoryIds) {
        await query(
          'INSERT INTO codexweb_content_categories (content_id, category_id) VALUES (?, ?)',
          [content.id, categoryId],
        )
      }
    },
    async deleteContent(contentId) {
      await query('DELETE FROM codexweb_content_categories WHERE content_id = ?', [contentId])
      await query('UPDATE codexweb_content SET parent_id = NULL WHERE parent_id = ?', [contentId])
      await query('DELETE FROM codexweb_content WHERE id = ?', [contentId])
    },
    async hasChildPages(parentId) {
      const rows = await query(
        "SELECT id FROM codexweb_content WHERE type = 'page' AND parent_id = ?",
        [parentId],
      )
      return rows.length > 0
    },
    async listPublicComments(postId) {
      return query(
        `SELECT id, body, author_name, created_at, updated_at
         FROM codexweb_comments
         WHERE post_id = ?
         ORDER BY created_at ASC, id ASC`,
        [postId],
      )
    },
    async listManagedComments(authorId) {
      const filters = authorId ? 'WHERE cm.author_id = ?' : ''
      return query(
        `SELECT cm.id, cm.post_id, cm.author_id, cm.author_name, cm.body,
                cm.created_at, cm.updated_at, c.title AS post_title, c.slug AS post_slug
         FROM codexweb_comments cm
         INNER JOIN codexweb_content c ON c.id = cm.post_id
         ${filters}
         ORDER BY cm.created_at DESC, cm.id DESC`,
        authorId ? [authorId] : [],
      )
    },
    async findCommentById(commentId) {
      const rows = await query(
        `SELECT cm.id, cm.post_id, cm.author_id, cm.author_name, cm.body,
                cm.created_at, cm.updated_at, c.title AS post_title, c.slug AS post_slug
         FROM codexweb_comments cm
         INNER JOIN codexweb_content c ON c.id = cm.post_id
         WHERE cm.id = ?`,
        [commentId],
      )
      return rows[0] || null
    },
    async createComment({ id, postId, authorId, authorName, body }) {
      await query(
        `INSERT INTO codexweb_comments (id, post_id, author_id, author_name, body)
         VALUES (?, ?, ?, ?, ?)`,
        [id, postId, authorId, authorName, body],
      )
    },
    async updateComment(commentId, body) {
      await query(
        'UPDATE codexweb_comments SET body = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
        [body, commentId],
      )
    },
    async deleteComment(commentId) {
      await query('DELETE FROM codexweb_comments WHERE id = ?', [commentId])
    },
    async listCategories() {
      return query('SELECT id, name, slug, created_at FROM codexweb_categories ORDER BY name ASC')
    },
    async findCategoriesByIds(categoryIds) {
      if (categoryIds.length === 0) return []
      const placeholders = categoryIds.map(() => '?').join(', ')
      return query(`SELECT id FROM codexweb_categories WHERE id IN (${placeholders})`, categoryIds)
    },
    async createCategory({ id, name, slug }) {
      await query('INSERT INTO codexweb_categories (id, name, slug) VALUES (?, ?, ?)', [
        id,
        name,
        slug,
      ])
    },
    async deleteCategory(categoryId) {
      await query('DELETE FROM codexweb_categories WHERE id = ?', [categoryId])
    },
    async listMedia(authorId) {
      return query(
        `SELECT id, file_name, mime_type, alt_text, title, description, created_at
         FROM codexweb_media
         ${authorId ? 'WHERE author_id = ?' : ''}
         ORDER BY created_at DESC`,
        authorId ? [authorId] : [],
      )
    },
    async findMediaById(mediaId, authorId) {
      const rows = await query(
        `SELECT id, file_name, mime_type, data, alt_text FROM codexweb_media
         WHERE id = ?${authorId ? ' AND author_id = ?' : ''}`,
        authorId ? [mediaId, authorId] : [mediaId],
      )
      return rows[0] || null
    },
    async createMedia({ id, authorId, fileName, mimeType, data, altText, title, description }) {
      await query(
        `INSERT INTO codexweb_media
         (id, author_id, file_name, mime_type, data, alt_text, title, description)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, authorId, fileName, mimeType, data, altText || null, title, description || null],
      )
    },
    async updateMediaMetadata(mediaId, { fileName, title, description }) {
      await query(
        'UPDATE codexweb_media SET file_name = ?, title = ?, description = ? WHERE id = ?',
        [fileName, title, description, mediaId],
      )
    },
    async deleteMedia(mediaId) {
      await query(
        'UPDATE codexweb_content SET featured_media_id = NULL WHERE featured_media_id = ?',
        [mediaId],
      )
      await query('DELETE FROM codexweb_media WHERE id = ?', [mediaId])
    },
    async deleteExpiredSessions(now) {
      await query('DELETE FROM codexweb_sessions WHERE expires_at <= ?', [now])
    },
    async findActiveIpBlock(ipAddress, now) {
      const rows = await query(
        `SELECT ip_address, is_permanent, expires_at, created_at
         FROM codexweb_ip_blocks
         WHERE ip_address = ? AND (is_permanent = ? OR expires_at > ?)`,
        [ipAddress, true, now],
      )
      return rows[0] || null
    },
    async listActiveIpBlocks(now) {
      return query(
        `SELECT ip_address, is_permanent, expires_at, created_at
         FROM codexweb_ip_blocks
         WHERE is_permanent = ? OR expires_at > ?
         ORDER BY created_at DESC, ip_address ASC`,
        [true, now],
      )
    },
    async recordFailedLoginAttempt({ ipAddress, now, windowMs }) {
      try {
        await query(
          `INSERT INTO codexweb_login_attempts
           (ip_address, failed_attempts, window_started_at) VALUES (?, ?, ?)`,
          [ipAddress, 1, now],
        )
      } catch (error) {
        if (!isDuplicateEntryError(error)) throw error
        const cutoff = now - windowMs
        await query(
          `UPDATE codexweb_login_attempts
           SET failed_attempts = CASE WHEN window_started_at <= ? THEN 1 ELSE failed_attempts + 1 END,
               window_started_at = CASE WHEN window_started_at <= ? THEN ? ELSE window_started_at END
           WHERE ip_address = ?`,
          [cutoff, cutoff, now, ipAddress],
        )
      }
      const rows = await query(
        'SELECT failed_attempts FROM codexweb_login_attempts WHERE ip_address = ?',
        [ipAddress],
      )
      return Number(rows[0].failed_attempts)
    },
    async clearLoginAttempts(ipAddress) {
      await query('DELETE FROM codexweb_login_attempts WHERE ip_address = ?', [ipAddress])
    },
    async createTemporaryIpBlock({ ipAddress, expiresAt }) {
      const existing = await query(
        'SELECT is_permanent FROM codexweb_ip_blocks WHERE ip_address = ?',
        [ipAddress],
      )
      if (existing[0]) {
        if (!existing[0].is_permanent) {
          await query('UPDATE codexweb_ip_blocks SET expires_at = ? WHERE ip_address = ?', [
            expiresAt,
            ipAddress,
          ])
        }
        return
      }
      try {
        await query(
          'INSERT INTO codexweb_ip_blocks (ip_address, is_permanent, expires_at) VALUES (?, ?, ?)',
          [ipAddress, false, expiresAt],
        )
      } catch (error) {
        if (!isDuplicateEntryError(error)) throw error
        await query(
          'UPDATE codexweb_ip_blocks SET expires_at = ? WHERE ip_address = ? AND is_permanent = ?',
          [expiresAt, ipAddress, false],
        )
      }
    },
    async makeIpBlockPermanent(ipAddress) {
      const existing = await query(
        'SELECT ip_address FROM codexweb_ip_blocks WHERE ip_address = ?',
        [ipAddress],
      )
      if (existing[0]) {
        await query(
          'UPDATE codexweb_ip_blocks SET is_permanent = ?, expires_at = NULL WHERE ip_address = ?',
          [true, ipAddress],
        )
        return
      }
      try {
        await query(
          'INSERT INTO codexweb_ip_blocks (ip_address, is_permanent, expires_at) VALUES (?, ?, NULL)',
          [ipAddress, true],
        )
      } catch (error) {
        if (!isDuplicateEntryError(error)) throw error
        await query(
          'UPDATE codexweb_ip_blocks SET is_permanent = ?, expires_at = NULL WHERE ip_address = ?',
          [true, ipAddress],
        )
      }
    },
    async deleteIpBlock(ipAddress) {
      await query('DELETE FROM codexweb_ip_blocks WHERE ip_address = ?', [ipAddress])
      await query('DELETE FROM codexweb_login_attempts WHERE ip_address = ?', [ipAddress])
    },
  }
}

const isDuplicateEntryError = (error) => {
  const sqlServerNumber =
    error.number ||
    (error.originalError && error.originalError.info && error.originalError.info.number)
  return (
    error.code === 'ER_DUP_ENTRY' ||
    error.code === '23505' ||
    [2601, 2627].includes(sqlServerNumber)
  )
}

module.exports = { createDatabaseClient, getDatabaseConfig, isDuplicateEntryError }
