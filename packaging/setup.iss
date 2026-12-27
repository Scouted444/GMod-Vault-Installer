; Builds GMod-Vault-Setup.exe with Inno Setup 6.
; ISCC /DAppVersion=3.0.1 packaging\setup.iss
#ifndef AppVersion
  #define AppVersion "3.0.0"
#endif

[Setup]
AppId={{7B0C2E6D-3B1A-4E0E-9A55-6E3C1F0D8A41}
AppName=GMod Vault
AppVersion={#AppVersion}
AppVerName=GMod Vault {#AppVersion}
AppPublisher=GMod Vault
AppPublisherURL=https://gmodvault.pages.dev
VersionInfoVersion={#AppVersion}
DefaultDirName={autopf}\GMod Vault
PrivilegesRequired=lowest
MinVersion=10.0.17763
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
DisableWelcomePage=no
DisableDirPage=yes
DisableProgramGroupPage=yes
DisableReadyPage=yes
CloseApplications=yes
RestartApplications=no
WizardStyle=modern
WizardImageFile=wizard-100.bmp,wizard-150.bmp,wizard-200.bmp
WizardSmallImageFile=small-100.bmp,small-200.bmp
SetupIconFile=..\app\assets\gmodvault.ico
UninstallDisplayIcon={app}\GMod Vault.exe
UninstallDisplayName=GMod Vault
OutputDir=..\out
OutputBaseFilename=GMod-Vault-Setup
Compression=lzma2/max
SolidCompression=yes

[Messages]
SetupWindowTitle=GMod Vault
WelcomeLabel1=Install GMod Vault
WelcomeLabel2=Put addons, maps, dupes and saves into Garry's Mod with one click, and switch them off or remove them whenever you like.%n%nIt installs just for you and doesn't need admin rights.
ClickNext=Press Install to start.
FinishedHeadingLabel=GMod Vault is ready
FinishedLabel=Press Install to GMod on the website, or drop any file onto the app.
FinishedLabelNoIcons=Press Install to GMod on the website, or drop any file onto the app.
ClickFinish=
ConfirmUninstall=Remove GMod Vault from this PC?%n%nAddons and maps you installed with it stay in Garry's Mod. To take those out too, press No and remove them in the app first.

[InstallDelete]
Type: filesandordirs; Name: "{app}\_internal"

[Files]
Source: "..\out\GMod Vault\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{autoprograms}\GMod Vault"; Filename: "{app}\GMod Vault.exe"
Name: "{autodesktop}\GMod Vault"; Filename: "{app}\GMod Vault.exe"; Check: WantsDesktop

[Registry]
; Install to GMod links on the website
Root: HKA; Subkey: "Software\Classes\gmodvault"; ValueType: string; ValueData: "URL:GMod Vault"; Flags: uninsdeletekey
Root: HKA; Subkey: "Software\Classes\gmodvault"; ValueType: string; ValueName: "URL Protocol"; ValueData: ""
Root: HKA; Subkey: "Software\Classes\gmodvault\DefaultIcon"; ValueType: string; ValueData: "{app}\GMod Vault.exe,0"
Root: HKA; Subkey: "Software\Classes\gmodvault\shell\open\command"; ValueType: string; ValueData: """{app}\GMod Vault.exe"" ""%1"""
; Offers the app under Open with for .gma files
Root: HKA; Subkey: "Software\Classes\GModVault.gma"; ValueType: string; ValueData: "Garry's Mod addon"; Flags: uninsdeletekey
Root: HKA; Subkey: "Software\Classes\GModVault.gma\shell\open\command"; ValueType: string; ValueData: """{app}\GMod Vault.exe"" ""%1"""
Root: HKA; Subkey: "Software\Classes\.gma\OpenWithProgids"; ValueType: string; ValueName: "GModVault.gma"; ValueData: ""; Flags: uninsdeletevalue

[Run]
Filename: "{app}\GMod Vault.exe"; Description: "Open GMod Vault"; Flags: nowait postinstall skipifsilent

[UninstallRun]
Filename: "{sys}\taskkill.exe"; Parameters: "/IM ""GMod Vault.exe"""; Flags: runhidden; RunOnceId: "CloseApp"

[Code]
var
  DesktopBox: TNewCheckBox;

procedure InitializeWizard;
begin
  DesktopBox := TNewCheckBox.Create(WizardForm);
  DesktopBox.Parent := WizardForm.WelcomePage;
  DesktopBox.Left := WizardForm.WelcomeLabel2.Left;
  DesktopBox.Width := WizardForm.WelcomeLabel2.Width;
  DesktopBox.Height := ScaleY(22);
  DesktopBox.Top := WizardForm.WelcomePage.ClientHeight - ScaleY(46);
  DesktopBox.Anchors := [akLeft, akBottom];
  DesktopBox.Caption := 'Add a shortcut to my desktop';
  WizardForm.WelcomeLabel2.Height := DesktopBox.Top - WizardForm.WelcomeLabel2.Top - ScaleY(8);
  // When updating, only keep a desktop shortcut that is still there.
  DesktopBox.Checked := (WizardForm.PrevAppDir = '') or FileExists(ExpandConstant('{autodesktop}\GMod Vault.lnk'));
end;

function WantsDesktop: Boolean;
begin
  Result := DesktopBox.Checked;
end;

procedure CurPageChanged(CurPageID: Integer);
begin
  if CurPageID = wpWelcome then
    WizardForm.NextButton.Caption := SetupMessage(msgButtonInstall);
end;
