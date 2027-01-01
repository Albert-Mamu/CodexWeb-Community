# CodexWeb Community

**CodexWeb Community** is a fully functional Content Management System (CMS) designed to help users easily create, manage, and maintain website content.

It provides essential website management features, user role management, article publishing, page management, and media gallery management through an integrated interface.

## Features

CodexWeb Community includes the following features:

1. **Site Settings** – Manage website configuration and general settings.
2. **User Roles & Permissions** – Three user access levels:
   - User
   - Editor
   - Admin
3. **Profile Settings** – Manage user profile information.
4. **Article Management** – Create, edit, publish, and manage articles.
5. **Page Management** – Create and manage website pages.
6. **Media Gallery** – Manage and organize website media files.

## Installation Guide

Follow these steps to install and run CodexWeb Community.

### 1. Create a Database

Prepare a database on your server.

The default database name is:

```sql
codexweb
```

### 2. Configure Environment Variables

Copy the `.env.example` file.

Rename the copied file from:

```text
.env.example
```

to:

```text
.env
```

### 3. Configure Database Connection

Open the `.env` file and adjust the server and database configuration according to your environment.

Configure the following settings:

- Server host
- Application port
- Database name
- Database username
- Database password

Make sure the database credentials match your database server configuration.

### 4. Install Dependencies

Open your terminal and navigate to the CodexWeb application directory.

Run the following command:

```bash
npm install
```

This will install all required dependencies.

### 5. Start the Application

After the installation is complete, run:

```bash
npm start
```

### 6. Access CodexWeb

Once the application is running, open your web browser and visit:

**http://localhost:3000**

You can now access and start using CodexWeb Community.

---

## Default Configuration

| Configuration | Default Value |
|---|---|
| Application Name | CodexWeb Community |
| Database Name | codexweb |
| Application Port | 3000 |
| Local URL | http://localhost:3000 |

## User Access Levels

CodexWeb Community provides three user access levels:

| Role | Description |
|---|---|
| User | Standard user access. |
| Editor | Access for managing website content. |
| Admin | Administrative access to website management. |

## License & Source Code

Please refer to the project's official documentation and licensing terms for further information.

---

## Updates

### V.5.7.3
1. Bug fixes from the previous version
2. Adding a language setting feature
3. Adding a 3rd party plugin upload feature

### V.5.7.2
1. Add the date, time, and author's name at the top of the article/page.
2. Add an IP blacklist feature.
3. Add a feature that limits login attempts to 5; if these fail, the IP address will be blocked for 1 hour.

---

**Youtube Video**  
*https://youtu.be/JZERUfFuzJg*

**CodexWeb Community**  
*A Flexible CMS for Modern Website Management.*
