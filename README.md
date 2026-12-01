# Jenkins AutoDeploy — Automated Website Deployment System

An educational, production-style CI/CD control plane and automated deployment architecture demonstrating the complete **GitHub → Jenkins (Docker) → Local Windows Website Directory** workflow.

## Architecture Overview

1. **Source Control (GitHub)**: Developers push commits to the configured branch (`main` / `master`).
2. **Change Detection**:
   - **Webhook Mode**: GitHub sends an HTTP `POST` push payload to `/api/webhooks/github` (or directly to Jenkins `/github-webhook/`).
   - **Polling Mode**: Jenkins `pollSCM('H/2 * * * *')` and the AutoDeploy Change Detector check the remote branch HEAD commit SHA automatically.
3. **CI/CD Execution (Jenkins)**: Jenkins executes the Declarative `Jenkinsfile` inside Docker:
   - `Source Checkout` → `Install Dependencies` (`npm ci`) → `Typecheck & Lint` (`npm run lint`) → `Build Website` (`npm run build`) → `Validate Artifact` (verifies `dist/index.html` and writes `.deploy-manifest.json`) → `Deploy to Local Directory` (copies validated assets into `/var/deploy_target`).
4. **Local Windows Hosting**: `/var/deploy_target` inside the Jenkins container is bind-mounted directly to your local Windows directory (e.g., `C:\AutoDeploy\www`), making updates immediately live on IIS, Nginx for Windows, or the included PowerShell server.

---

## Prerequisites (Windows 10 / 11)

- **Docker Desktop for Windows** (WSL 2 backend enabled)
- **Git for Windows** (`git --version`)
- **Node.js 22 LTS** (`node -v`)
- **PowerShell 5.1+** or **Windows Terminal**

---

## Step 1: Prepare Local Windows Deployment Directory

Open PowerShell and create the target directory where deployed website files will live:

```powershell
New-Item -ItemType Directory -Path "C:\AutoDeploy\www" -Force
```

Clone the repository and create your environment file:

```powershell
git clone https://github.com/<your-username>/<your-repo>.git
cd <your-repo>
Copy-Item .env.example .env
```

Edit `.env` and set `WINDOWS_DEPLOY_DIR=C:\\AutoDeploy\\www` and `DEPLOY_DIR=C:\\AutoDeploy\\www` (or `./deployed-site` on Linux/macOS).

---

## Step 2: Start Jenkins with Docker Compose

Build and start the custom Jenkins LTS container (includes Node.js 22 LTS, Git, and Pipeline/GitHub plugins):

```powershell
$env:WINDOWS_DEPLOY_DIR="C:\AutoDeploy\www"
docker compose up -d --build
```

Verify the container is healthy:

```powershell
docker ps
docker logs jenkins-autodeploy
```

Retrieve the initial Jenkins administrator password:

```powershell
docker exec jenkins-autodeploy cat /var/jenkins_home/secrets/initialAdminPassword
```

Open **http://localhost:8080**, paste the password, create your admin user, and generate a Jenkins API Token under **User → Configure → API Token**.

---

## Step 3: Create the Jenkins Pipeline Job

1. In Jenkins, click **New Item**.
2. Enter the name `jenkins-autodeploy-website`, select **Pipeline**, and click **OK**.
3. Under **Build Triggers**, enable **GitHub hook trigger for GITScm polling** and **Poll SCM** (`H/2 * * * *`).
4. Under **Pipeline**:
   - **Definition**: `Pipeline script from SCM`
   - **SCM**: `Git`
   - **Repository URL**: `https://github.com/<your-username>/<your-repo>.git`
   - **Branch Specifier**: `*/main`
   - **Script Path**: `Jenkinsfile`
5. Click **Save**.

---

## Step 4: Connect GitHub (Webhook & Polling)

### Option A: Automatic Polling (Zero Tunneling Required)
`Jenkinsfile` configures `pollSCM('H/2 * * * *')`, and the AutoDeploy backend includes a configurable GitHub Commit Watcher. Every push to GitHub is detected automatically without exposing localhost to the internet.

### Option B: Instant Push Webhooks (Local Windows via ngrok / Cloudflare Tunnel)
1. Expose your local AutoDeploy server (port `9000`) or Jenkins (port `8080`):
   ```powershell
   ngrok http 9000
   ```
2. In your GitHub repository, open **Settings → Webhooks → Add webhook**:
   - **Payload URL**: `https://<your-ngrok-domain>/api/webhooks/github`
   - **Content type**: `application/json`
   - **Secret**: Match `GITHUB_WEBHOOK_SECRET` in `.env`
   - **Events**: `Just the push event`

---

## Step 5: Run the AutoDeploy Control Plane

Install dependencies and launch the full-stack dashboard:

```powershell
npm install
npm run dev
```

Open **http://localhost:9000**. Configure your Jenkins URL (`http://localhost:8080`), Jenkins API Token, GitHub Owner/Repo, and Local Deployment Directory (`C:\AutoDeploy\www` or `./deployed-site`) in **Settings**, then click **Test Connections**.

---

## Step 6: Serve the Deployed Local Website on Windows

### Option 1: Built-in AutoDeploy Static Host
Any files deployed into `DEPLOY_DIR` are immediately verifiable at **http://localhost:9000/deployed-site/**.

### Option 2: Dedicated Windows PowerShell Host
```powershell
powershell -ExecutionPolicy Bypass -File .\deploy\windows-serve.ps1 -DeployPath "C:\AutoDeploy\www" -Port 8090
```
Open **http://localhost:8090**.

### Option 3: Windows IIS
1. Open **IIS Manager** (`inetmgr`).
2. Right-click **Sites → Add Website**.
3. Set **Physical path** to `C:\AutoDeploy\www` and **Port** to `8085`.

---

## Testing & Verification Checklist

1. **Jenkins Offline Resilience**: Stop Jenkins (`docker compose stop jenkins`) and verify the dashboard reports `Jenkins Offline` with connection error diagnostics instead of simulating builds.
2. **Real Build Trigger**: Start Jenkins (`docker compose start jenkins`), click **Trigger Build** in the Jenkins module, and confirm console logs stream from the real Jenkins build.
3. **GitHub Auto-Detection**: Push a commit to your GitHub repo (`git commit --allow-empty -m "test: trigger deploy" && git push`), click **Check GitHub Now** (or wait for the polling interval / webhook), and verify the new commit triggers a build.
4. **Local Deployment & Repeatability**: Run two consecutive deployments and confirm `.deploy-manifest.json` updates its `buildNumber`, `deployedAt` timestamp, and `indexSha256` inside `DEPLOY_DIR`.
5. **Failure Safety**: Introduce a TypeScript syntax error and run a build—verify Stage `Typecheck & Lint` halts cleanly and preserves the previous working website in `DEPLOY_DIR`.
Latest deployment test: GitHub to Jenkins AutoDeploy.