// =============================================================================
// Jenkins AutoDeploy — Declarative CI/CD Pipeline
// Workflow: GitHub Push -> Jenkins Build & Test -> Local Windows Website Deploy
// =============================================================================

pipeline {
  agent any

  options {
    timestamps()
    timeout(time: 15, unit: 'MINUTES')
    buildDiscarder(logRotator(numToKeepStr: '20', artifactNumToKeepStr: '10'))
    disableConcurrentBuilds()
  }

  triggers {
    // Trigger immediately on GitHub Webhook push events
    githubPush()
    // Fallback SCM polling every 2 minutes for local Windows setups without public webhook tunnels
    pollSCM('H/2 * * * *')
  }

  environment {
    APP_NAME            = 'jenkins-autodeploy'
    NODE_ENV            = 'production'
    CI                  = 'true'
    // Inside Docker container, /var/deploy_target is bind-mounted to the local Windows directory (e.g., C:\AutoDeploy\www)
    DEPLOY_TARGET_DIR   = "${env.DEPLOY_TARGET_DIR ?: '/var/deploy_target'}"
    STAGE_TEMP_DIR      = "${env.WORKSPACE}/.deploy_staging"
  }

  stages {
    stage('Source Checkout') {
      steps {
        script {
          echo "Checking out repository source..."
          def scmVars = checkout scm
          env.GIT_COMMIT_SHORT = scmVars.GIT_COMMIT ? scmVars.GIT_COMMIT.take(7) : 'unknown'
          env.GIT_COMMIT_FULL  = scmVars.GIT_COMMIT ?: 'unknown'
          env.GIT_BRANCH_NAME  = scmVars.GIT_BRANCH ?: 'main'
        }
        sh '''
          echo "Commit: ${GIT_COMMIT_FULL}"
          echo "Branch: ${GIT_BRANCH_NAME}"
          git log -1 --pretty=format:"Author: %an <%ae> | Date: %ad | Message: %s"
          echo ""
        '''
      }
    }

    stage('Install Dependencies') {
      steps {
        echo "Installing Node.js dependencies cleanly..."
        sh '''
          node -v
          npm -v
          npm ci --include=dev --no-audit --no-fund
        '''
      }
    }

    stage('Typecheck & Lint') {
      steps {
        echo "Running TypeScript static verification..."
        sh 'npm run lint'
      }
    }

    stage('Build Website') {
      steps {
        echo "Building production Vite bundle..."
        sh 'npm run build'
      }
    }

    stage('Validate Artifact') {
      steps {
        echo "Verifying compiled bundle integrity..."
        sh '''
          if [ ! -f "dist/index.html" ]; then
            echo "ERROR: dist/index.html is missing after build!" >&2
            exit 1
          fi

          ASSET_COUNT=$(find dist -type f | wc -l)
          if [ "$ASSET_COUNT" -lt 2 ]; then
            echo "ERROR: Expected compiled assets in dist/, found only $ASSET_COUNT file(s)." >&2
            exit 1
          fi

          INDEX_SHA=$(sha256sum dist/index.html | awk '{print $1}')
          DEPLOYED_AT=$(date -u +"%Y-%m-%dT%H:%M:%SZ")

          cat > dist/.deploy-manifest.json <<EOF
{
  "appName": "${APP_NAME}",
  "buildNumber": ${BUILD_NUMBER},
  "commitSha": "${GIT_COMMIT_FULL}",
  "commitShort": "${GIT_COMMIT_SHORT}",
  "branch": "${GIT_BRANCH_NAME}",
  "deployedAt": "${DEPLOYED_AT}",
  "indexSha256": "${INDEX_SHA}",
  "fileCount": ${ASSET_COUNT},
  "source": "jenkins"
}
EOF
          echo "Bundle validated: ${ASSET_COUNT} files, index.html sha256=${INDEX_SHA}"
        '''
      }
    }

    stage('Deploy to Local Directory') {
      steps {
        echo "Deploying validated build to ${DEPLOY_TARGET_DIR}..."
        sh '''
          if [ ! -d "${DEPLOY_TARGET_DIR}" ]; then
            mkdir -p "${DEPLOY_TARGET_DIR}"
          fi

          rm -rf "${STAGE_TEMP_DIR}"
          mkdir -p "${STAGE_TEMP_DIR}"
          cp -r dist/. "${STAGE_TEMP_DIR}/"

          # Clear previous site assets safely and sync new build
          find "${DEPLOY_TARGET_DIR}" -mindepth 1 -maxdepth 1 -exec rm -rf {} +
          cp -r "${STAGE_TEMP_DIR}/." "${DEPLOY_TARGET_DIR}/"

          if [ ! -f "${DEPLOY_TARGET_DIR}/index.html" ] || [ ! -f "${DEPLOY_TARGET_DIR}/.deploy-manifest.json" ]; then
            echo "ERROR: Post-deployment verification failed in ${DEPLOY_TARGET_DIR}" >&2
            exit 1
          fi

          echo "Deployment successful -> ${DEPLOY_TARGET_DIR}"
          cat "${DEPLOY_TARGET_DIR}/.deploy-manifest.json"
        '''
      }
    }
  }

  
  post {
    success {
      archiveArtifacts artifacts: 'dist/.deploy-manifest.json',
                       fingerprint: true,
                       allowEmptyArchive: false

      echo "Build #${BUILD_NUMBER} (${GIT_COMMIT_SHORT}) deployed successfully to ${DEPLOY_TARGET_DIR}."
    }

    failure {
      echo "Build #${BUILD_NUMBER} FAILED."
    }

    always {
      sh 'rm -rf "${STAGE_TEMP_DIR}" || true'
      cleanWs(
        cleanWhenNotBuilt: false,
        deleteDirs: true,
        disableDeferredWipeout: true,
        notFailBuild: true
      )
    }
  }

