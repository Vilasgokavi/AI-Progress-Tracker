import { execFileSync } from 'node:child_process'
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const env = process.env
const sdk = env.ANDROID_HOME || env.ANDROID_SDK_ROOT
if (!sdk)
  throw new Error(
    'Set ANDROID_HOME to an Android SDK with platform 35 and build-tools 35.0.0.',
  )
for (const name of [
  'ANDROID_KEYSTORE',
  'ANDROID_KEY_ALIAS',
  'ANDROID_STORE_PASSWORD',
  'ANDROID_KEY_PASSWORD',
])
  if (!env[name]) throw new Error('Set ' + name + ' to sign the APK.')

const versionCode = env.APK_VERSION_CODE || '1'
const versionName = env.APK_VERSION_NAME || '1.0.0'
if (
  !/^[1-9]\d{0,8}$/.test(versionCode) ||
  !/^[a-z0-9][a-z0-9.+-]{0,79}$/i.test(versionName)
)
  throw new Error('Invalid Android version code or name.')

const webUrl = env.PROGRESSFLOW_ANDROID_URL?.trim()
let origin = ''
if (webUrl) {
  const url = new URL(webUrl)
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== '/'
  )
    throw new Error(
      'PROGRESSFLOW_ANDROID_URL must be the HTTPS origin of the deployed app.',
    )
  origin = url.origin
}

const tools = env.ANDROID_BUILD_TOOLS_DIR || join(sdk, 'build-tools', '35.0.0')
const platform =
  env.ANDROID_PLATFORM_JAR ||
  join(sdk, 'platforms', 'android-35', 'android.jar')
const windows = process.platform === 'win32'
const exe = (name) => name + (windows ? '.exe' : '')
const jdk = (name) =>
  env.JAVA_HOME ? join(env.JAVA_HOME, 'bin', exe(name)) : exe(name)
const buildTool = (name) => join(tools, exe(name))
const run = (program, args) =>
  execFileSync(program, args, { stdio: 'inherit', windowsHide: true })
const source = join(root, 'android')
const tempRoot = resolve(root, '.android-build')
mkdirSync(tempRoot, { recursive: true })
const temp = mkdtempSync(join(tempRoot, 'apk-'))
const output = resolve(process.argv[2] || join(tempRoot, 'progressflow.apk'))
mkdirSync(dirname(output), { recursive: true })

try {
  const javaSettings = join(temp, 'BuildSettings.java')
  writeFileSync(
    javaSettings,
    'package org.progressflow.mobile;\nfinal class BuildSettings { static final String WEB_URL = ' +
      JSON.stringify(origin) +
      '; }\n',
  )
  const classes = join(temp, 'classes')
  const dex = join(temp, 'dex')
  mkdirSync(classes)
  mkdirSync(dex)
  run(jdk('javac'), [
    '--release',
    '8',
    '-encoding',
    'UTF-8',
    '-cp',
    platform,
    '-d',
    classes,
    join(source, 'src', 'org', 'progressflow', 'mobile', 'MainActivity.java'),
    join(source, 'src', 'org', 'progressflow', 'mobile', 'ProgressNotifications.java'),
    javaSettings,
  ])
  const jar = join(temp, 'classes.jar')
  run(jdk('jar'), ['--create', '--file', jar, '-C', classes, '.'])
  run(jdk('java'), [
    '-cp',
    join(tools, 'lib', 'd8.jar'),
    'com.android.tools.r8.D8',
    '--min-api',
    '23',
    '--lib',
    platform,
    '--output',
    dex,
    jar,
  ])
  const resources = join(temp, 'resources.zip')
  const manifest = join(temp, 'AndroidManifest.xml')
  const manifestSource = readFileSync(
    join(source, 'AndroidManifest.xml'),
    'utf8',
  )
  writeFileSync(
    manifest,
    env.APK_PREVIEW === '1'
      ? manifestSource
          .replace(
            'package="org.progressflow.mobile"',
            'package="org.progressflow.mobile.preview"',
          )
          .replace(
            'android:label="ProgressFlow"',
            'android:label="ProgressFlow Preview"',
          )
      : manifestSource,
  )
  const unsigned = join(temp, 'unsigned.apk')
  const aligned = join(temp, 'aligned.apk')
  run(buildTool('aapt2'), [
    'compile',
    '--dir',
    join(source, 'res'),
    '-o',
    resources,
  ])
  run(buildTool('aapt2'), [
    'link',
    '-o',
    unsigned,
    '-I',
    platform,
    '--manifest',
    manifest,
    '--min-sdk-version',
    '23',
    '--target-sdk-version',
    '35',
    '--version-code',
    versionCode,
    '--version-name',
    versionName,
    resources,
  ])
  run(jdk('jar'), ['--update', '--file', unsigned, '-C', dex, 'classes.dex'])
  run(buildTool('zipalign'), ['-f', '4', unsigned, aligned])
  const signer = join(tools, 'lib', 'apksigner.jar')
  run(jdk('java'), [
    '-jar',
    signer,
    'sign',
    '--ks',
    resolve(env.ANDROID_KEYSTORE),
    '--ks-key-alias',
    env.ANDROID_KEY_ALIAS,
    '--ks-pass',
    'env:ANDROID_STORE_PASSWORD',
    '--key-pass',
    'env:ANDROID_KEY_PASSWORD',
    '--v4-signing-enabled',
    'false',
    '--out',
    output,
    aligned,
  ])
  run(jdk('java'), ['-jar', signer, 'verify', '--verbose', output])
  console.log('Verified APK at ' + output)
} finally {
  if (dirname(resolve(temp)) === tempRoot)
    rmSync(temp, { recursive: true, force: true })
}
