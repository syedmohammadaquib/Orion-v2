export interface ProjectFile {
  content: string;
  language?: string;
}

export interface RunInstructions {
  frameworkName: string;
  setup: string[];
  run: string[];
  note?: string;
}

function packageJson(files: Record<string, ProjectFile>) {
  try {
    return JSON.parse(files['package.json']?.content ?? '') as {
      scripts?: Record<string, string>;
      packageManager?: string;
    };
  } catch {
    return {};
  }
}

function getNodeInstructions(
  files: Record<string, ProjectFile>,
  framework: string,
): RunInstructions {
  const pkg = packageJson(files);
  const packageManager = pkg.packageManager?.split('@')[0] ??
    (files['pnpm-lock.yaml'] ? 'pnpm' : files['yarn.lock'] ? 'yarn' : files['bun.lock'] || files['bun.lockb'] ? 'bun' : 'npm');
  const installCommand = {
    pnpm: 'pnpm install',
    yarn: 'yarn install',
    bun: 'bun install',
    npm: 'npm install',
  }[packageManager] ?? 'npm install';
  const scripts = pkg.scripts ?? {};
  const startCommand = scripts.dev
    ? `${packageManager} ${packageManager === 'npm' ? 'run ' : ''}dev`
    : scripts.start
      ? `${packageManager} ${packageManager === 'npm' ? 'run ' : ''}start`
      : scripts.build
        ? `${packageManager} ${packageManager === 'npm' ? 'run ' : ''}build`
        : null;

  return {
    frameworkName: framework === 'nextjs' ? 'Next.js' : framework === 'node' ? 'Node.js' : 'React / Vite',
    setup: [installCommand],
    run: startCommand ? [startCommand] : ['Check package.json for available scripts.'],
    note: startCommand ? undefined : 'This project has no dev, start, or build script in package.json.',
  };
}

export function getRunInstructions(
  files: Record<string, ProjectFile>,
  framework = '',
): RunInstructions {
  const paths = Object.keys(files);
  const normalizedFramework = framework.toLowerCase();

  if (paths.includes('package.json') || ['react', 'vite', 'nextjs', 'node'].includes(normalizedFramework)) {
    return getNodeInstructions(files, normalizedFramework);
  }

  if (
    paths.includes('requirements.txt') ||
    paths.includes('pyproject.toml') ||
    paths.includes('manage.py') ||
    paths.some((path) => path.endsWith('.py')) ||
    normalizedFramework === 'python'
  ) {
    const fastApiFile = Object.entries(files).find(([, file]) =>
      /\b\w+\s*=\s*FastAPI\s*\(/.test(file.content),
    );
    if (fastApiFile) {
      const [, file] = fastApiFile;
      const appName = file.content.match(/\b(\w+)\s*=\s*FastAPI\s*\(/)?.[1] ?? 'app';
      const moduleName = fastApiFile[0].replace(/\.py$/, '').replace(/[\\/]/g, '.');
      return {
        frameworkName: 'FastAPI',
        setup: paths.includes('requirements.txt')
          ? ['python -m pip install -r requirements.txt']
          : ['python -m pip install fastapi uvicorn'],
        run: [`python -m uvicorn ${moduleName}:${appName} --reload`],
        note: 'Requires Python. If your app module or ASGI variable has a different name, adjust the command accordingly.',
      };
    }

    if (paths.includes('manage.py')) {
      return {
        frameworkName: 'Django',
        setup: paths.includes('requirements.txt')
          ? ['python -m pip install -r requirements.txt']
          : ['python -m pip install django'],
        run: ['python manage.py runserver'],
        note: 'Requires Python and Django.',
      };
    }

    const pythonEntry = ['main.py', 'app.py', 'server.py'].find((path) => paths.includes(path));
    return {
      frameworkName: 'Python',
      setup: paths.includes('requirements.txt')
        ? ['python -m pip install -r requirements.txt']
        : paths.includes('pyproject.toml')
          ? ['python -m pip install .']
          : [],
      run: pythonEntry ? [`python ${pythonEntry}`] : ['Check the project README for its entry point.'],
      note: 'Requires Python. Create and activate a virtual environment before installing dependencies.',
    };
  }

  if (paths.includes('go.mod') || normalizedFramework === 'go') {
    return {
      frameworkName: 'Go',
      setup: ['go mod download'],
      run: ['go run .'],
      note: 'Requires the Go toolchain.',
    };
  }

  if (paths.includes('Cargo.toml') || normalizedFramework === 'rust') {
    return {
      frameworkName: 'Rust',
      setup: ['cargo build'],
      run: ['cargo run'],
      note: 'Requires Rust and Cargo.',
    };
  }

  if (
    paths.includes('pom.xml') ||
    paths.includes('build.gradle') ||
    paths.includes('build.gradle.kts') ||
    normalizedFramework === 'java'
  ) {
    const hasMavenWrapper = paths.includes('mvnw.cmd') || paths.includes('mvnw');
    const hasGradleWrapper = paths.includes('gradlew.bat') || paths.includes('gradlew');
    const isMaven = paths.includes('pom.xml');
    const isGradle = paths.includes('build.gradle') || paths.includes('build.gradle.kts');
    return {
      frameworkName: 'Java',
      setup: [],
      run: isMaven
        ? [hasMavenWrapper ? '.\\mvnw.cmd spring-boot:run' : 'mvn spring-boot:run']
        : isGradle
          ? [hasGradleWrapper ? '.\\gradlew.bat bootRun' : 'gradle bootRun']
          : ['Check the project README for build and run commands.'],
      note: 'Requires a compatible JDK and Maven or Gradle.',
    };
  }

  return {
    frameworkName: framework || 'Project',
    setup: [],
    run: ['Check the generated README or project configuration for setup and run commands.'],
    note: 'Install the language runtime and tools required by this project.',
  };
}
