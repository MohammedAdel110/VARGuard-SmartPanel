export type Language = 'en' | 'ar';

export interface Translations {
  brand: {
    name: string;
    subtitle: string;
    shortSubtitle: string;
    tagline: string;
  };
  onboarding: {
    skip: string;
    connecting: string;
    syncingTelemetry: string;
    verifyingSafety: string;
    ready: string;
    offlineStandby: string;
    version: string;
    connectionErrorTitle: string;
    connectionErrorSubtitle: string;
    retryButton: string;
  };
  topbar: {
    live: string;
    reconnecting: string;
    disconnected: string;
    hwOnline: string;
    hwOffline: string;
    dayMode: string;
    nightMode: string;
    switchToDay: string;
    switchToNight: string;
    audioArmed: string;
    audioMuted: string;
    replayIntro: string;
    coverMode: string;
    timeLapse: string;
  };
  systemStatus: {
    NOMINAL: string;
    MAINTENANCE_ATTENTION: string;
    CRITICAL_HEALTH: string;
    SECURITY_WARNING: string;
    HARDWARE_OFFLINE: string;
    FIRE_EMERGENCY: string;
  };
  watchdog: {
    title: string;
    wsDisconnected: string;
    lastUpdateAgo: string;
    noHeartbeatYet: string;
    staleWarning: string;
  };
  health: {
    sectionTitle: string;
    sectionSubtitle: string;
    capacitor: string;
    detunedReactor: string;
    detunedReactor7: string;
    sohLabel: string;
    rulLabel: string;
    daysUnit: string;
    hoursUnit: string;
    yearsUnit: string;
    energized: string;
    standby: string;
    stage: string;
    accelFactor: string;
    stress: {
      IDLE: string;
      NOMINAL: string;
      ELEVATED: string;
      OVERSTRESS: string;
      CRITICAL: string;
    };
  };
  telemetry: {
    sectionTitle: string;
    liveWaveform: string;
    voltage: string;
    current: string;
    powerFactor: string;
    frequency: string;
    ambientTemp: string;
    thdVoltage: string;
    voltageAxis: string;
    currentAxis: string;
    noSamples: string;
    samplesCount: string;
    nominalRef: string;
  };
  access: {
    sectionTitle: string;
    doorClosed: string;
    doorOpen: string;
    doorAjar: string;
    unauthorizedAlert: string;
    unauthorizedSub: string;
    currentlyInside: string;
    lastAuthorized: string;
    openDuration: string;
    openedAt: string;
    lastEvent: string;
    biometricId: string;
    noRecentEvents: string;
    cabinetSecured: string;
    latchRequired: string;
    recentActivity: string;
  };
  maintenance: {
    sectionTitle: string;
    statusOk: string;
    statusDueSoon: string;
    statusOverdue: string;
    daysRemaining: string;
    daysOverdue: string;
    operatingHours: string;
    nextServiceDate: string;
    lastServiceDate: string;
    cycleProgress: string;
  };
  cover: {
    tapToWake: string;
    panelLabel: string;
    locationLabel: string;
    standbyReady: string;
    enterHmi: string;
  };
  fire: {
    criticalBanner: string;
    emergencyHeading: string;
    acknowledgedHeading: string;
    evacuateInstruction: string;
    acknowledgedInstruction: string;
    zone: string;
    smokeLevel: string;
    triggeredAt: string;
    acknowledgedBy: string;
    acknowledgedAt: string;
    sensorStatus: string;
    sensorHigh: string;
    sensorSafe: string;
    awaitingMobileAck: string;
    awaitingMobileReset: string;
    muteSiren: string;
    unmuteSiren: string;
    sirenMuted: string;
    sirenActive: string;
    autoplayBlocked: string;
    enableSirenNow: string;
    readOnlyKioskNote: string;
  };
  nav: {
    kiosk: string;
    mobile: string;
    simulator: string;
  };
  placeholder: {
    mobileTitle: string;
    mobileBadge: string;
    mobileDesc: string;
    mobileFeatures: string[];
    simTitle: string;
    simBadge: string;
    simDesc: string;
    simFeatures: string[];
    backToKiosk: string;
  };
  errorBoundary: {
    title: string;
    subtitle: string;
    reloadButton: string;
    detailsLabel: string;
  };
  mobile: {
    appTitle: string;
    tabs: {
      overview: string;
      alerts: string;
      assets: string;
      engineers: string;
      manageTeam: string;
      myTeam: string;
      safety: string;
    };
    roles: {
      SUPER_ADMIN: string;
      ADMIN: string;
      ENGINEER: string;
    };
    login: {
      pageTitle: string;
      pageSubtitle: string;
      identifierLabel: string;
      identifierPlaceholder: string;
      passwordLabel: string;
      passwordPlaceholder: string;
      signInBtn: string;
      signingInBtn: string;
      missingFieldsError: string;
      invalidCredentialsError: string;
      inactiveAccountError: string;
      backToKiosk: string;
      secureBadge: string;
    };
    profile: {
      title: string;
      subtitle: string;
      coreIdentityTitle: string;
      coreIdentityLockedHint: string;
      photoSectionTitle: string;
      changePhotoBtn: string;
      uploadPhotoBtn: string;
      contactSectionTitle: string;
      phoneLabel: string;
      phonePlaceholder: string;
      savePhoneBtn: string;
      phoneSavedSuccess: string;
      photoSavedSuccess: string;
      securitySectionTitle: string;
      currentPasswordLabel: string;
      newPasswordLabel: string;
      confirmPasswordLabel: string;
      updatePasswordBtn: string;
      passwordMismatchError: string;
      passwordTooShortError: string;
      passwordSavedSuccess: string;
      logoutBtn: string;
    };
    header: {
      myProfile: string;
      logout: string;
      quickSwitch: string;
      openKiosk: string;
      openSimulator: string;
    };
    auth: {
      permissionDenied: string;
      sessionExpired: string;
      signedInAs: string;
      openProfileBtn: string;
      logoutBtn: string;
      adminRequiredHint: string;
      respondingAsLabel: string;
    };
    fireStrip: {
      activeTitle: string;
      acknowledgedTitle: string;
      openFireControl: string;
      sensorHighShort: string;
      sensorSafeShort: string;
      zoneFallback: string;
    };
    toast: {
      dismiss: string;
      viewAlerts: string;
    };
    overview: {
      systemHealthTitle: string;
      liveKpisTitle: string;
      componentHealthTitle: string;
      viewAllAssets: string;
      doorStatusTitle: string;
      maintenanceSummaryTitle: string;
      viewSafety: string;
      viewAccessLog: string;
      tapToInspect: string;
      noTelemetryYet: string;
      liveClock: string;
      facility: string;
      location: string;
    };
    alerts: {
      segmentNotifications: string;
      segmentAccessLog: string;
      filterAll: string;
      filterUnread: string;
      filterCritical: string;
      filterFire: string;
      filterHealth: string;
      filterSecurity: string;
      filterMaintenance: string;
      markAllRead: string;
      markingAll: string;
      unreadLabel: string;
      readLabel: string;
      emptyNotifications: string;
      emptyAccessLogs: string;
      refresh: string;
      justNow: string;
      minutesAgo: string;
      hoursAgo: string;
      daysAgo: string;
      pushTitle: string;
      pushEnabled: string;
      pushNotEnabled: string;
      pushBlocked: string;
      pushHttpsRequired: string;
      pushServerDisabled: string;
      pushHttpsDesc: string;
      pushBlockedDesc: string;
      pushServerDisabledDesc: string;
      pushReadyDesc: string;
      pushActiveDesc: string;
      enablePushBtn: string;
      disablePushBtn: string;
      pushWorking: string;
      eventTypes: {
        AUTHORIZED_OPEN: string;
        PANEL_CLOSED: string;
        DOOR_AJAR: string;
        UNAUTHORIZED_ATTEMPT: string;
      };
      unauthorizedUnknown: string;
      unrecognizedCredential: string;
      durationLabel: string;
      methodLabel: string;
    };
    assets: {
      sectionSubtitle: string;
      editDatasheet: string;
      logReplacement: string;
      ratedVoltage: string;
      ratedCurrent: string;
      capacitance: string;
      reactivePower: string;
      inductance: string;
      detuningFactor: string;
      expectedLife: string;
      ratedTemp: string;
      maxOvervoltage: string;
      maxOvercurrent: string;
      voltageExponent: string;
      currentExponent: string;
      thermalDoubling: string;
      thdLimit: string;
      consumedLife: string;
      lastReplaced: string;
      neverReplaced: string;
      datasheetModalTitle: string;
      componentName: string;
      manufacturer: string;
      modelNumber: string;
      stageNumber: string;
      basicSpecs: string;
      electricalRatings: string;
      stressModelParams: string;
      saveChanges: string;
      saving: string;
      cancel: string;
      replaceModalTitle: string;
      replaceWarningTitle: string;
      replaceWarningBody: string;
      signingEngineer: string;
      selectEngineer: string;
      signatureLabel: string;
      signaturePlaceholder: string;
      newUnitSpecLabel: string;
      newUnitSpecPlaceholder: string;
      notesLabel: string;
      notesPlaceholder: string;
      confirmReplaceCheck: string;
      confirmReplaceBtn: string;
      replacing: string;
      noActiveEngineers: string;
      savedSuccess: string;
      replacedSuccess: string;
      validationPositive: string;
      validationRange: string;
      validationRequired: string;
      validationMinChars: string;
      validationSelectEngineer: string;
      validationConfirmCheck: string;
    };
    engineers: {
      searchPlaceholder: string;
      addEngineer: string;
      editEngineer: string;
      uploadPhoto: string;
      activate: string;
      deactivate: string;
      deleteEngineer: string;
      activeBadge: string;
      inactiveBadge: string;
      adminBadge: string;
      operatorBadge: string;
      biometricId: string;
      fullName: string;
      role: string;
      team: string;
      department: string;
      email: string;
      phone: string;
      initialPassword: string;
      resetPasswordOptional: string;
      passwordPlaceholder: string;
      passwordMinHint: string;
      adminToggle: string;
      activeToggle: string;
      manageTeamTitle: string;
      manageTeamSubtitle: string;
      myTeamTitle: string;
      myTeamReadOnlyHint: string;
      adminRoleRestrictedHint: string;
      emptySearch: string;
      emptyList: string;
      createModalTitle: string;
      editModalTitle: string;
      saveBtn: string;
      createBtn: string;
      savingBtn: string;
      photoModalTitle: string;
      choosePhotoBtn: string;
      photoHint: string;
      uploadPhotoBtn: string;
      uploadingBtn: string;
      photoTooLarge: string;
      photoInvalidType: string;
      deleteConfirmTitle: string;
      deleteConfirmBody: string;
      confirmDeleteBtn: string;
      deletingBtn: string;
      duplicateBiometricError: string;
      lastAdminError: string;
      createdSuccess: string;
      updatedSuccess: string;
      photoUpdatedSuccess: string;
      deletedSuccess: string;
      countLabel: string;
    };
    safety: {
      fireSectionTitle: string;
      fireNormalTitle: string;
      fireNormalDesc: string;
      sensorSafeNormal: string;
      fireActiveTitle: string;
      fireAcknowledgedTitle: string;
      tapToEnableSiren: string;
      sirenBlockedHint: string;
      step1Title: string;
      step1Desc: string;
      step2Title: string;
      step2Desc: string;
      acknowledgeBtn: string;
      acknowledging: string;
      safeResetBtn: string;
      resetting: string;
      interlockBlockedTitle: string;
      interlockBlockedDesc: string;
      interlockNeedAck: string;
      confirmSafeCheck: string;
      ackNotesPlaceholder: string;
      resetNotesPlaceholder: string;
      lastResetBy: string;
      lastResetAt: string;
      fireHistoryTitle: string;
      noFireEvents: string;
      ackSuccess: string;
      resetSuccess: string;
      maintenanceSectionTitle: string;
      logMaintenanceBtn: string;
      configureScheduleBtn: string;
      scheduleIntervalDays: string;
      scheduleIntervalHours: string;
      maintenanceHistoryTitle: string;
      noMaintenanceLogs: string;
      completeModalTitle: string;
      scheduleModalTitle: string;
      maintenanceType: string;
      typeRoutine: string;
      typeCorrective: string;
      checklistLabel: string;
      checklistItems: string[];
      maintenanceNotesPlaceholder: string;
      submitMaintenanceBtn: string;
      submittingBtn: string;
      saveScheduleBtn: string;
      maintenanceLoggedSuccess: string;
      scheduleUpdatedSuccess: string;
      preferencesTitle: string;
      themeLabel: string;
      languageLabel: string;
      operatorAuthLabel: string;
      workspaceViewsLabel: string;
      componentReplacementTag: string;
      routineTag: string;
      correctiveTag: string;
    };
    common: {
      retry: string;
      close: string;
      cancel: string;
      loading: string;
      optional: string;
      dismiss: string;
    };
  };
  simulator: {
    pageTitle: string;
    pageSubtitle: string;
    topbar: {
      openKiosk: string;
      openMobile: string;
      keysBtn: string;
      keysUnlocked: string;
      keysLocked: string;
      keysPartial: string;
    };
    ribbon: {
      systemStatus: string;
      fireState: string;
      gpioPin: string;
      pinHigh: string;
      pinSafe: string;
      doorState: string;
      agingSpeed: string;
      componentSoh: string;
      fireNormal: string;
      fireActive: string;
      fireAcknowledged: string;
    };
    telemetry: {
      title: string;
      subtitle: string;
      liveLoop: string;
      liveLoopDesc: string;
      heartbeatLoop: string;
      heartbeatLoopDesc: string;
      microJitter: string;
      sendSingleFrame: string;
      sendSingleHeartbeat: string;
      simulateDisconnect: string;
      resumeRpiLink: string;
      disconnectCountdown: string;
      disconnectOfflineReached: string;
      disconnectHint: string;
      presetsTitle: string;
      presets: {
        nominal: { title: string; desc: string };
        overvoltage: { title: string; desc: string };
        harmonics: { title: string; desc: string };
        stage1Fault: { title: string; desc: string };
      };
      slidersTitle: string;
      lineVoltage: string;
      totalCurrent: string;
      powerFactor: string;
      gridFrequency: string;
      ambientTemp: string;
      thdVoltage: string;
      componentsTitle: string;
      componentsHint: string;
      energizedLabel: string;
      standbyLabel: string;
      tempOffset: string;
      currentOffset: string;
      resetOffsets: string;
      framesSent: string;
      heartbeatsSent: string;
      running: string;
      paused: string;
    };
    timelapse: {
      title: string;
      subtitle: string;
      activeMultiplier: string;
      pauseLabel: string;
      realTimeLabel: string;
      acceleratedWarning: string;
      resetToOne: string;
      updating: string;
    };
    access: {
      title: string;
      subtitle: string;
      selectEngineer: string;
      loadingEngineers: string;
      noEngineers: string;
      reloadEngineers: string;
      authMethod: string;
      authorizedOpenBtn: string;
      closeLatchBtn: string;
      unauthorizedSectionTitle: string;
      unknownIdLabel: string;
      unknownIdPlaceholder: string;
      unauthorizedBtn: string;
      unauthorizedZeroAttribNote: string;
      doorAjarHelperTitle: string;
      doorAjarCurrentThreshold: string;
      setDemo10sBtn: string;
      restore300sBtn: string;
      doorAjarCountdownHint: string;
    };
    fire: {
      title: string;
      subtitle: string;
      zoneLabel: string;
      zonePlaceholder: string;
      smokeDensityLabel: string;
      triggerHighBtn: string;
      clearSafeBtn: string;
      interlockGuideTitle: string;
      step1Title: string;
      step1Desc: string;
      step2Title: string;
      step2Desc: string;
      step3Title: string;
      step3Desc: string;
      openMobileResetLink: string;
      latchedNotice: string;
    };
    log: {
      title: string;
      subtitle: string;
      clearBtn: string;
      empty: string;
      entriesCount: string;
      colTime: string;
      colStatus: string;
      colAction: string;
      colDetail: string;
    };
    keysModal: {
      title: string;
      subtitle: string;
      adminKeyLabel: string;
      adminKeyHint: string;
      adminKeyPlaceholder: string;
      hardwareKeyLabel: string;
      hardwareKeyHint: string;
      hardwareKeyPlaceholder: string;
      adminActive: string;
      adminUnset: string;
      hardwareActive: string;
      hardwareUnset: string;
      saveKeysBtn: string;
      clearAllBtn: string;
      cancelBtn: string;
      sessionStorageNote: string;
      authRequiredAdmin: string;
      authRequiredHardware: string;
    };
  };
}

export const translations: Record<Language, Translations> = {
  en: {
    brand: {
      name: 'VARGuard',
      subtitle: 'Smart Capacitor Bank Monitoring & Protection System',
      shortSubtitle: 'Power Factor Correction • Smart Panel',
      tagline: 'LV Switchgear Telemetry & Protection HMI',
    },
    onboarding: {
      skip: 'Skip',
      connecting: 'Connecting to Panel Telemetry...',
      syncingTelemetry: 'Synchronizing Capacitor Bank & Reactor Health...',
      verifyingSafety: 'Verifying Fire Safety & Biometric Interlocks...',
      ready: 'All Subsystems Synchronized',
      offlineStandby: 'HMI Ready — Awaiting Hardware Heartbeat',
      version: 'HMI v2.0 • IEC 60831',
      connectionErrorTitle: 'Unable to Reach Panel Backend',
      connectionErrorSubtitle:
        'Initial telemetry snapshot could not be loaded. Verify the backend server and network connection.',
      retryButton: 'Retry',
    },
    topbar: {
      live: 'LIVE',
      reconnecting: 'RECONNECTING',
      disconnected: 'OFFLINE',
      hwOnline: 'RPi Edge Online',
      hwOffline: 'Hardware Stale',
      dayMode: 'Day',
      nightMode: 'Night',
      switchToDay: 'Switch to Day Mode',
      switchToNight: 'Switch to Night Mode',
      audioArmed: 'Siren Armed',
      audioMuted: 'Siren Muted',
      replayIntro: 'Replay Intro',
      coverMode: 'Cover',
      timeLapse: 'Sim',
    },
    systemStatus: {
      NOMINAL: 'System Nominal',
      MAINTENANCE_ATTENTION: 'Maintenance Attention',
      CRITICAL_HEALTH: 'Critical Component Health',
      SECURITY_WARNING: 'Cabinet Security Warning',
      HARDWARE_OFFLINE: 'Hardware Offline / Stale',
      FIRE_EMERGENCY: 'Critical Fire Emergency',
    },
    watchdog: {
      title: 'HARDWARE OFFLINE / STALE DATA',
      wsDisconnected: 'Live WebSocket connection lost — attempting automatic reconnection.',
      lastUpdateAgo: 'Last heartbeat',
      noHeartbeatYet: 'No hardware heartbeat received yet.',
      staleWarning: 'Live telemetry gauges may be outdated. Verify RPi Edge controller link.',
    },
    health: {
      sectionTitle: 'Capacitor Bank & Detuned Reactor Health',
      sectionSubtitle: 'Real-time State of Health (SoH) & IEC 60831 thermal-voltage life model',
      capacitor: 'Power Capacitor',
      detunedReactor: 'Detuned Filter Reactor',
      detunedReactor7: '7% Detuned Filter Reactor',
      sohLabel: 'State of Health',
      rulLabel: 'Est. Remaining Life',
      daysUnit: 'days',
      hoursUnit: 'hrs',
      yearsUnit: 'yrs',
      energized: 'ENERGIZED',
      standby: 'STANDBY',
      stage: 'Stage',
      accelFactor: 'Aging',
      stress: {
        IDLE: 'Idle',
        NOMINAL: 'Nominal',
        ELEVATED: 'Elevated',
        OVERSTRESS: 'Overstress',
        CRITICAL: 'Critical',
      },
    },
    telemetry: {
      sectionTitle: 'Live Electrical Telemetry',
      liveWaveform: 'Voltage & Current Trend',
      voltage: 'Line Voltage',
      current: 'Total Current',
      powerFactor: 'Power Factor',
      frequency: 'Grid Frequency',
      ambientTemp: 'Cabinet Temp',
      thdVoltage: 'Harmonic THD-V',
      voltageAxis: 'Voltage (V)',
      currentAxis: 'Current (A)',
      noSamples: 'Awaiting live telemetry samples...',
      samplesCount: 'samples',
      nominalRef: '400 V / 50 Hz Nominal',
    },
    access: {
      sectionTitle: 'Access Control & Security',
      doorClosed: 'DOOR CLOSED',
      doorOpen: 'DOOR OPEN',
      doorAjar: 'DOOR AJAR',
      unauthorizedAlert: 'UNAUTHORIZED ACCESS ATTEMPT',
      unauthorizedSub: 'Unrecognized biometric credential rejected at cabinet lock',
      currentlyInside: 'Authorized Engineer Active',
      lastAuthorized: 'Last Authorized Entry',
      openDuration: 'Open Duration',
      openedAt: 'Opened At',
      lastEvent: 'Last Event',
      biometricId: 'Credential',
      noRecentEvents: 'No recent cabinet access events recorded.',
      cabinetSecured: 'Cabinet door latched & magnetically secured',
      latchRequired: 'Cabinet left open past threshold — close and latch door immediately',
      recentActivity: 'Recent Log',
    },
    maintenance: {
      sectionTitle: 'Preventive Maintenance',
      statusOk: 'ON SCHEDULE',
      statusDueSoon: 'DUE SOON',
      statusOverdue: 'OVERDUE',
      daysRemaining: 'Days Remaining',
      daysOverdue: 'Days Overdue',
      operatingHours: 'Operating Hours',
      nextServiceDate: 'Next Scheduled Service',
      lastServiceDate: 'Last Completed',
      cycleProgress: 'Service Cycle',
    },
    cover: {
      tapToWake: 'Touch screen or press any key to enter Live HMI',
      panelLabel: 'Panel ID',
      locationLabel: 'Location',
      standbyReady: 'Monitoring Active in Background',
      enterHmi: 'Open Dashboard',
    },
    fire: {
      criticalBanner: 'CRITICAL FIRE ALARM — IMMEDIATE INTERVENTION REQUIRED',
      emergencyHeading: 'FIRE DETECTED IN CAPACITOR PANEL',
      acknowledgedHeading: 'FIRE EMERGENCY ACKNOWLEDGED — LATCHED',
      evacuateInstruction:
        'De-energize upstream feeder immediately, follow electrical fire safety protocol, and acknowledge via VARGuard Mobile PWA.',
      acknowledgedInstruction:
        'Alarm siren silenced by authorized engineer. Latch remains active until physical sensor clears and safe reset is signed.',
      zone: 'Affected Zone',
      smokeLevel: 'Smoke Density',
      triggeredAt: 'Triggered At',
      acknowledgedBy: 'Acknowledged By',
      acknowledgedAt: 'Acknowledged At',
      sensorStatus: 'Physical Sensor Pin',
      sensorHigh: 'SENSOR STILL HIGH (FAULT ACTIVE)',
      sensorSafe: 'SENSOR SAFE — AWAITING MOBILE RESET',
      awaitingMobileAck: 'Kiosk is Read-Only • Acknowledge on Engineer Mobile PWA',
      awaitingMobileReset: 'Kiosk is Read-Only • Complete Safe Reset on Engineer Mobile PWA',
      muteSiren: 'Mute Local Siren',
      unmuteSiren: 'Unmute Siren',
      sirenMuted: 'Local Audio Muted',
      sirenActive: 'Audible Siren Active',
      autoplayBlocked: 'Browser blocked automatic emergency siren audio.',
      enableSirenNow: 'Tap to Enable Emergency Siren',
      readOnlyKioskNote: 'Safety Interlock: Alarm cannot be dismissed from kiosk panel.',
    },
    nav: {
      kiosk: 'Kiosk HMI',
      mobile: 'Engineer PWA',
      simulator: 'Lab Simulator',
    },
    placeholder: {
      mobileTitle: 'Engineer Mobile PWA',
      mobileBadge: 'Scheduled for Milestone 3',
      mobileDesc:
        'Dedicated mobile-first operations console for authorized electrical engineers — biometric profile management, datasheet editing, signed component replacements, preventive maintenance sign-off, and two-step Fire Alarm Acknowledge / Reset with Web Push notifications.',
      mobileFeatures: [
        'Push Notifications & Live Incident Feed',
        'Two-Step Signed Fire Alarm Acknowledge & Reset',
        'Capacitor & Reactor Datasheet Editor + Replacement Sign-Off',
        'Biometric Engineer Enrollment & Profile Photos',
      ],
      simTitle: 'Hardware & Stress Simulator',
      simBadge: 'Scheduled for Milestone 4',
      simDesc:
        'Interactive virtual Raspberry Pi Edge lab bench for live graduation defense demonstrations — inject overvoltage, harmonic distortion, accelerated time-lapse aging, biometric door events, and fire sensor faults in real time.',
      simFeatures: [
        'Time-Lapse Health Aging Multiplier (1× to 100,000×)',
        'Live Voltage / Current / THD-V / Thermal Stress Injection',
        'Authorized, Unauthorized & Door-Ajar Access Scenarios',
        'Physical Fire Sensor Pin HIGH / SAFE Fault Latch Testing',
      ],
      backToKiosk: 'Return to Kiosk HMI',
    },
    errorBoundary: {
      title: 'HMI Display Recovery Required',
      subtitle: 'An unexpected rendering fault occurred. Panel safety monitoring continues on the server.',
      reloadButton: 'Reload Industrial HMI',
      detailsLabel: 'Diagnostic Trace',
    },
    mobile: {
      appTitle: 'Engineer Companion',
      tabs: {
        overview: 'Overview',
        alerts: 'Alerts',
        assets: 'Assets',
        engineers: 'Team',
        manageTeam: 'Manage Team',
        myTeam: 'My Team',
        safety: 'Safety',
      },
      roles: {
        SUPER_ADMIN: 'Super Admin',
        ADMIN: 'Admin',
        ENGINEER: 'Engineer',
      },
      login: {
        pageTitle: 'VARGuard Operator Sign In',
        pageSubtitle: 'Authenticate with your Biometric ID or Email to access the Engineer Companion.',
        identifierLabel: 'Biometric ID or Email',
        identifierPlaceholder: 'BIO-1001 or name@varguard.local',
        passwordLabel: 'Password',
        passwordPlaceholder: 'Enter your password',
        signInBtn: 'Sign In',
        signingInBtn: 'Signing In...',
        missingFieldsError: 'Please enter both your Biometric ID / Email and password.',
        invalidCredentialsError: 'Invalid credentials. Check your Biometric ID / Email and password.',
        inactiveAccountError: 'This account is inactive. Please contact a Super Admin or Admin.',
        backToKiosk: 'Return to Kiosk HMI',
        secureBadge: 'Role-Based Access Control • JWT Secured',
      },
      profile: {
        title: 'My Profile',
        subtitle: 'Manage your profile photo, contact phone, and password.',
        coreIdentityTitle: 'Core Identity (Admin Managed)',
        coreIdentityLockedHint: 'Core identity fields are locked and can only be updated by an Admin.',
        photoSectionTitle: 'Profile Photo',
        changePhotoBtn: 'Choose New Photo',
        uploadPhotoBtn: 'Upload Photo',
        contactSectionTitle: 'Contact Details',
        phoneLabel: 'Phone Number',
        phonePlaceholder: '+20 100 ...',
        savePhoneBtn: 'Save Phone',
        phoneSavedSuccess: 'Phone number updated.',
        photoSavedSuccess: 'Profile photo updated.',
        securitySectionTitle: 'Change Password',
        currentPasswordLabel: 'Current Password',
        newPasswordLabel: 'New Password',
        confirmPasswordLabel: 'Confirm New Password',
        updatePasswordBtn: 'Update Password',
        passwordMismatchError: 'New password and confirmation do not match.',
        passwordTooShortError: 'New password must be at least 6 characters.',
        passwordSavedSuccess: 'Password updated successfully.',
        logoutBtn: 'Sign Out',
      },
      header: {
        myProfile: 'My Profile',
        logout: 'Sign Out',
        quickSwitch: 'Switch View',
        openKiosk: 'Kiosk HMI',
        openSimulator: 'Simulator',
      },
      auth: {
        permissionDenied: 'Insufficient permissions for this action.',
        sessionExpired: 'Your session has expired. Please sign in again.',
        signedInAs: 'Signed In Account',
        openProfileBtn: 'My Profile',
        logoutBtn: 'Sign Out',
        adminRequiredHint: 'Admin or Super Admin privileges required.',
        respondingAsLabel: 'Responding Engineer (Auto-Attributed)',
      },
      fireStrip: {
        activeTitle: 'ACTIVE FIRE ALARM',
        acknowledgedTitle: 'FIRE ALARM LATCHED',
        openFireControl: 'Open Fire Control',
        sensorHighShort: 'PIN HIGH',
        sensorSafeShort: 'PIN SAFE',
        zoneFallback: 'Main Capacitor Compartment',
      },
      toast: {
        dismiss: 'Dismiss',
        viewAlerts: 'View',
      },
      overview: {
        systemHealthTitle: 'Panel Health Status',
        liveKpisTitle: 'Live Electrical Telemetry',
        componentHealthTitle: 'Bank & Reactor Health',
        viewAllAssets: 'All Assets',
        doorStatusTitle: 'Cabinet Access',
        maintenanceSummaryTitle: 'Preventive Service',
        viewSafety: 'Safety & Service',
        viewAccessLog: 'Access Log',
        tapToInspect: 'Tap any asset to edit datasheet or log replacement',
        noTelemetryYet: 'Awaiting live telemetry samples...',
        liveClock: 'Facility Time',
        facility: 'Facility',
        location: 'Location',
      },
      alerts: {
        segmentNotifications: 'Notifications',
        segmentAccessLog: 'Access Log',
        filterAll: 'All',
        filterUnread: 'Unread',
        filterCritical: 'Critical',
        filterFire: 'Fire',
        filterHealth: 'Health',
        filterSecurity: 'Security',
        filterMaintenance: 'Maintenance',
        markAllRead: 'Mark All Read',
        markingAll: 'Updating...',
        unreadLabel: 'Unread',
        readLabel: 'Read',
        emptyNotifications: 'No notifications match the selected filter.',
        emptyAccessLogs: 'No cabinet access events recorded yet.',
        refresh: 'Refresh',
        justNow: 'Just now',
        minutesAgo: 'm ago',
        hoursAgo: 'h ago',
        daysAgo: 'd ago',
        pushTitle: 'Background Push Alerts',
        pushEnabled: 'Enabled',
        pushNotEnabled: 'Not Enabled',
        pushBlocked: 'Blocked',
        pushHttpsRequired: 'HTTPS Required on LAN',
        pushServerDisabled: 'In-App Live Feed',
        pushHttpsDesc: 'Browser Web Push requires HTTPS or localhost. Real-time in-app alerts remain active over WebSocket.',
        pushBlockedDesc: 'Notifications are blocked in your browser settings. Enable permission for this site to receive push alerts.',
        pushServerDisabledDesc: 'VAPID Web Push keys are not enabled on this panel server. Live WebSocket alerts are active in-app.',
        pushReadyDesc: 'Subscribe this device to receive fire, security, and health alerts even when the app is minimized.',
        pushActiveDesc: 'This device is subscribed to background Web Push notifications from this panel.',
        enablePushBtn: 'Enable Push',
        disablePushBtn: 'Unsubscribe',
        pushWorking: 'Updating...',
        eventTypes: {
          AUTHORIZED_OPEN: 'Authorized Open',
          PANEL_CLOSED: 'Panel Closed',
          DOOR_AJAR: 'Door Left Ajar',
          UNAUTHORIZED_ATTEMPT: 'Unauthorized Attempt',
        },
        unauthorizedUnknown: 'Unidentified Person',
        unrecognizedCredential: 'Rejected Biometric ID',
        durationLabel: 'Duration',
        methodLabel: 'Method',
      },
      assets: {
        sectionSubtitle: 'IEC 60831 thermal-voltage health & datasheet parameters',
        editDatasheet: 'Edit Datasheet',
        logReplacement: 'Log Replacement',
        ratedVoltage: 'Rated Voltage',
        ratedCurrent: 'Rated Current',
        capacitance: 'Capacitance',
        reactivePower: 'Rated kVAR',
        inductance: 'Inductance',
        detuningFactor: 'Detuning Factor',
        expectedLife: 'Expected Life',
        ratedTemp: 'Rated Temp',
        maxOvervoltage: 'Max Overvoltage Ratio',
        maxOvercurrent: 'Max Overcurrent Ratio',
        voltageExponent: 'Voltage Exponent (n)',
        currentExponent: 'Current Exponent (m)',
        thermalDoubling: 'Thermal Doubling ΔT',
        thdLimit: 'THD-V Limit',
        consumedLife: 'Consumed Life',
        lastReplaced: 'Last Replaced',
        neverReplaced: 'Original Factory Unit',
        datasheetModalTitle: 'Edit Component Datasheet',
        componentName: 'Component Name',
        manufacturer: 'Manufacturer',
        modelNumber: 'Model Number',
        stageNumber: 'Stage #',
        basicSpecs: 'Identification',
        electricalRatings: 'Electrical Ratings',
        stressModelParams: 'IEC 60831 Aging Model',
        saveChanges: 'Save Datasheet',
        saving: 'Saving...',
        cancel: 'Cancel',
        replaceModalTitle: 'Log Signed Component Replacement',
        replaceWarningTitle: 'Health Counter Reset Warning',
        replaceWarningBody: 'Logging a physical replacement immediately resets State of Health (SoH) to 100.0% and consumed life hours to 0, and records a signed audit entry.',
        signingEngineer: 'Authorized Engineer',
        selectEngineer: 'Select engineer...',
        signatureLabel: 'Engineer Signature',
        signaturePlaceholder: 'Type full name to sign',
        newUnitSpecLabel: 'New Unit Model / Serial',
        newUnitSpecPlaceholder: 'e.g. EPCOS B25673A4252A — S/N 2026-041',
        notesLabel: 'Replacement Notes',
        notesPlaceholder: 'Describe de-energization, torque verification, and replacement details...',
        confirmReplaceCheck: 'I confirm the unit was physically replaced, verified against datasheet ratings, and torqued safely.',
        confirmReplaceBtn: 'Sign & Reset Health to 100%',
        replacing: 'Recording...',
        noActiveEngineers: 'No active engineers available. Add an active engineer in the Team tab first.',
        savedSuccess: 'Datasheet specifications saved and synced.',
        replacedSuccess: 'Component replacement signed — SoH reset to 100%.',
        validationPositive: 'Must be a valid finite number greater than 0.',
        validationRange: 'Value is outside safe engineering limits.',
        validationRequired: 'This field is required.',
        validationMinChars: 'Must be at least 2 non-whitespace characters.',
        validationSelectEngineer: 'Please select an authorized signing engineer.',
        validationConfirmCheck: 'Please confirm physical replacement before submitting.',
      },
      engineers: {
        searchPlaceholder: 'Search name, role, team, or biometric ID...',
        addEngineer: 'Add Engineer',
        editEngineer: 'Edit',
        uploadPhoto: 'Photo',
        activate: 'Activate',
        deactivate: 'Deactivate',
        deleteEngineer: 'Delete',
        activeBadge: 'Active',
        inactiveBadge: 'Inactive',
        adminBadge: 'Admin',
        operatorBadge: 'Engineer',
        biometricId: 'Biometric ID',
        fullName: 'Full Name',
        role: 'Access Role',
        team: 'Team',
        department: 'Department',
        email: 'Email',
        phone: 'Phone',
        initialPassword: 'Initial Password',
        resetPasswordOptional: 'Reset Password',
        passwordPlaceholder: 'Min 6 characters',
        passwordMinHint: 'Minimum 6 characters required.',
        adminToggle: 'Admin Privileges',
        activeToggle: 'Active Account & Biometric Access',
        manageTeamTitle: 'Manage Team',
        manageTeamSubtitle: 'Enroll engineers, assign teams and roles, and control biometric access.',
        myTeamTitle: 'My Team',
        myTeamReadOnlyHint: 'Read-only directory of colleagues in your assigned team.',
        adminRoleRestrictedHint: 'Admins can only enroll or edit Engineer accounts.',
        emptySearch: 'No engineers match your search query.',
        emptyList: 'No authorized engineers registered yet.',
        createModalTitle: 'Enroll Team Member',
        editModalTitle: 'Edit Team Member',
        saveBtn: 'Save Changes',
        createBtn: 'Create Account',
        savingBtn: 'Saving...',
        photoModalTitle: 'Update Profile Photo',
        choosePhotoBtn: 'Choose Image (JPG / PNG / WebP)',
        photoHint: 'Accepted formats: JPEG, PNG, or WebP — maximum size 2 MB.',
        uploadPhotoBtn: 'Upload Photo',
        uploadingBtn: 'Uploading...',
        photoTooLarge: 'Image exceeds the 2 MB server upload limit.',
        photoInvalidType: 'Unsupported file type. Select JPEG, PNG, or WebP.',
        deleteConfirmTitle: 'Delete Account',
        deleteConfirmBody: 'Remove this user from biometric cabinet access and login? Historical audit logs will be preserved.',
        confirmDeleteBtn: 'Delete Account',
        deletingBtn: 'Deleting...',
        duplicateBiometricError: 'This Biometric ID or Email is already assigned to another account.',
        lastAdminError: 'Cannot deactivate, demote, or delete the last active Super Admin.',
        createdSuccess: 'Account created successfully.',
        updatedSuccess: 'Account updated.',
        photoUpdatedSuccess: 'Profile photo updated.',
        deletedSuccess: 'Account removed.',
        countLabel: 'members',
      },
      safety: {
        fireSectionTitle: 'Fire Safety Interlock Control',
        fireNormalTitle: 'Fire Protection Normal',
        fireNormalDesc: 'No active fire fault detected. Hardware GPIO pin is safe and latched alarms are clear.',
        sensorSafeNormal: 'SENSOR SAFE (NORMAL)',
        fireActiveTitle: 'ACTIVE FIRE EMERGENCY — SIREN SOUNDING',
        fireAcknowledgedTitle: 'ALARM ACKNOWLEDGED — LATCHED PENDING RESET',
        tapToEnableSiren: 'Tap to Enable Alarm Siren',
        sirenBlockedHint: 'Mobile browser blocked automatic alarm audio.',
        step1Title: 'Step 1 — Acknowledge Emergency',
        step1Desc: 'Silences kiosk siren and logs responding engineer. Latch stays active until verified safe.',
        step2Title: 'Step 2 — Safe System Reset',
        step2Desc: 'Clears latched fire alarm back to NORMAL once the physical sensor pin is SAFE.',
        acknowledgeBtn: 'Acknowledge & Silence Siren',
        acknowledging: 'Acknowledging...',
        safeResetBtn: 'Confirm Safe Reset to NORMAL',
        resetting: 'Resetting...',
        interlockBlockedTitle: 'Hardware Interlock Active',
        interlockBlockedDesc: 'Physical fire sensor is still HIGH — clear fault before safe reset.',
        interlockNeedAck: 'Acknowledge the active alarm first before safe reset is unlocked.',
        confirmSafeCheck: 'I have physically inspected the panel compartment and verified zero fire or smoke hazard.',
        ackNotesPlaceholder: 'Optional response note (e.g. Feeder isolated, inspecting bay B2)...',
        resetNotesPlaceholder: 'Inspection summary (min 2 chars, e.g. Compartment inspected & verified safe)...',
        lastResetBy: 'Last Reset By',
        lastResetAt: 'Last Reset At',
        fireHistoryTitle: 'Fire Event Audit Trail',
        noFireEvents: 'No fire alarm events logged.',
        ackSuccess: 'Fire emergency acknowledged — kiosk siren muted.',
        resetSuccess: 'Fire alarm safely reset to NORMAL.',
        maintenanceSectionTitle: 'Preventive Maintenance',
        logMaintenanceBtn: 'Log Completed Service',
        configureScheduleBtn: 'Configure Schedule',
        scheduleIntervalDays: 'Interval (Days)',
        scheduleIntervalHours: 'Interval (Operating Hours)',
        maintenanceHistoryTitle: 'Maintenance Logbook',
        noMaintenanceLogs: 'No maintenance records logged yet.',
        completeModalTitle: 'Log Completed Maintenance',
        scheduleModalTitle: 'Configure Service Schedule',
        maintenanceType: 'Service Type',
        typeRoutine: 'Routine Preventive',
        typeCorrective: 'Corrective Repair',
        checklistLabel: 'Inspection Checklist',
        checklistItems: [
          'Busbar & terminal torque verified',
          'Capacitor cans inspected (no swelling or leaks)',
          'Thermal camera hot-spot scan passed',
          'Cooling fans & enclosure filters cleaned',
          'Detuned reactor insulation & clearances checked',
        ],
        maintenanceNotesPlaceholder: 'Describe findings, torque readings, or corrective actions taken...',
        submitMaintenanceBtn: 'Sign & Reset Maintenance Cycle',
        submittingBtn: 'Submitting...',
        saveScheduleBtn: 'Update Schedule',
        maintenanceLoggedSuccess: 'Maintenance logged — service cycle reset.',
        scheduleUpdatedSuccess: 'Maintenance schedule updated.',
        preferencesTitle: 'Mobile Preferences & Session',
        themeLabel: 'Display Theme',
        languageLabel: 'Interface Language',
        operatorAuthLabel: 'Operator Session Key',
        workspaceViewsLabel: 'Workspace Views',
        componentReplacementTag: 'Replacement',
        routineTag: 'Routine',
        correctiveTag: 'Corrective',
      },
      common: {
        retry: 'Retry',
        close: 'Close',
        cancel: 'Cancel',
        loading: 'Loading...',
        optional: 'Optional',
        dismiss: 'Dismiss',
      },
    },
    simulator: {
      pageTitle: 'Hardware & Stress Simulator Lab',
      pageSubtitle: 'Virtual Raspberry Pi Edge Controller for Live Defense Demonstrations',
      topbar: {
        openKiosk: 'Open Kiosk HMI',
        openMobile: 'Open Engineer PWA',
        keysBtn: 'API Keys',
        keysUnlocked: 'Keys Active',
        keysLocked: 'Keys Unlocked / Lab',
        keysPartial: '1 Key Set',
      },
      ribbon: {
        systemStatus: 'System Status',
        fireState: 'Fire Latch',
        gpioPin: 'GPIO Pin',
        pinHigh: 'HIGH',
        pinSafe: 'SAFE',
        doorState: 'Cabinet Door',
        agingSpeed: 'Aging Speed',
        componentSoh: 'Live Component SoH & Stress',
        fireNormal: 'NORMAL',
        fireActive: 'ACTIVE',
        fireAcknowledged: 'ACKNOWLEDGED',
      },
      telemetry: {
        title: 'Virtual RPi Telemetry & Heartbeat Engine',
        subtitle: 'Streams validated IEC 60831 frames & keepalive heartbeats to /api/v1/hardware/*',
        liveLoop: 'Live Telemetry Loop (2s)',
        liveLoopDesc: 'Auto-injects panel & component telemetry every 2 seconds',
        heartbeatLoop: 'Heartbeat Loop (5s)',
        heartbeatLoopDesc: 'Independent RPi keepalive ping every 5 seconds',
        microJitter: 'Realistic Micro-Jitter',
        sendSingleFrame: 'Send Single Frame',
        sendSingleHeartbeat: 'Send Heartbeat',
        simulateDisconnect: 'Simulate RPi Disconnect',
        resumeRpiLink: 'Resume RPi Link',
        disconnectCountdown: 'Watchdog Offline Countdown',
        disconnectOfflineReached: 'HARDWARE OFFLINE / STALE DATA ACTIVE',
        disconnectHint: 'Stops both telemetry and heartbeat loops to demonstrate watchdog staleness on Kiosk & Mobile.',
        presetsTitle: '1-Click Graduation Defense Presets',
        presets: {
          nominal: {
            title: 'Nominal Lab Load',
            desc: '400V • 50Hz • PF 0.97 • 32°C • THD 2.1% • 1×',
          },
          overvoltage: {
            title: 'Overvoltage & Heatwave',
            desc: '455V • 62°C • THD 8.5% → OVERSTRESS / CRITICAL',
          },
          harmonics: {
            title: 'Severe Harmonics',
            desc: '415V • 52°C • THD 13.5% → Reactor & Cap Stress',
          },
          stage1Fault: {
            title: 'Stage-1 Cap Fault',
            desc: 'Elevated I & Temp on CAP-01 only (others Nominal)',
          },
        },
        slidersTitle: 'Electrical & Thermal Telemetry Controls',
        lineVoltage: 'Line Voltage',
        totalCurrent: 'Total Current',
        powerFactor: 'Power Factor',
        gridFrequency: 'Grid Frequency',
        ambientTemp: 'Cabinet Ambient Temp',
        thdVoltage: 'Harmonic THD-V',
        componentsTitle: 'Per-Stage Energized & Selective Fault Offsets',
        componentsHint: 'Toggle stages or inject thermal/current offsets on individual units without affecting others.',
        energizedLabel: 'ENERGIZED',
        standbyLabel: 'OFF',
        tempOffset: 'Temp Offset',
        currentOffset: 'Current Offset',
        resetOffsets: 'Reset Offsets',
        framesSent: 'Frames',
        heartbeatsSent: 'Heartbeats',
        running: 'RUNNING',
        paused: 'STOPPED',
      },
      timelapse: {
        title: 'Time-Lapse Health Aging Accelerator',
        subtitle: 'Fast-forward IEC 60831 dielectric & thermal life consumption via PATCH /api/v1/simulator/settings',
        activeMultiplier: 'Active Multiplier',
        pauseLabel: 'Pause',
        realTimeLabel: 'Real-Time',
        acceleratedWarning: 'Accelerated time-lapse aging active — SoH & operating hours are advancing rapidly!',
        resetToOne: 'Reset to 1×',
        updating: 'Syncing...',
      },
      access: {
        title: 'Biometric Access & Door-Ajar Simulator',
        subtitle: 'Inject reed-switch door events and unauthorized biometric scans via POST /api/v1/hardware/access',
        selectEngineer: 'Enrolled Engineer',
        loadingEngineers: 'Loading enrolled engineers...',
        noEngineers: 'No active engineers found',
        reloadEngineers: 'Reload',
        authMethod: 'Auth Method',
        authorizedOpenBtn: 'Authorized Door Open',
        closeLatchBtn: 'Close & Latch Door',
        unauthorizedSectionTitle: 'Unauthorized Biometric Attempt',
        unknownIdLabel: 'Unknown / Unregistered Biometric ID',
        unknownIdPlaceholder: 'BIO-INTRUDER-999',
        unauthorizedBtn: 'Inject Unauthorized Attempt',
        unauthorizedZeroAttribNote: 'Verifies zero attribution to enrolled engineers on Kiosk & Mobile alerts.',
        doorAjarHelperTitle: 'Fast Door-Ajar Watchdog Demo',
        doorAjarCurrentThreshold: 'Active Threshold',
        setDemo10sBtn: 'Set Demo (10s)',
        restore300sBtn: 'Restore Default (300s)',
        doorAjarCountdownHint: 'Lower threshold to 10s, click Authorized Door Open, and watch DOOR_AJAR trigger live.',
      },
      fire: {
        title: 'Physical Fire Sensor Pin (GPIO HIGH / SAFE)',
        subtitle: 'Test industrial fire latch interlock via POST /api/v1/hardware/fire-alarm',
        zoneLabel: 'Affected Compartment Zone',
        zonePlaceholder: 'Main Capacitor Compartment',
        smokeDensityLabel: 'Simulated Smoke Density',
        triggerHighBtn: 'Trigger Fire Sensor (GPIO HIGH)',
        clearSafeBtn: 'Clear Fire Sensor (GPIO SAFE)',
        interlockGuideTitle: '3-Step Live Defense Interlock Sequence',
        step1Title: '1. Trigger GPIO HIGH',
        step1Desc: 'Launches non-dismissible red crisis takeover + audible siren on /kiosk and emergency strip on /mobile.',
        step2Title: '2. Clear GPIO SAFE',
        step2Desc: 'Clears the physical sensor pin ONLY — industrial latch keeps alarm ACTIVE / ACKNOWLEDGED.',
        step3Title: '3. Engineer Ack + Safe Reset',
        step3Desc: 'Complete Step 1 Acknowledge & Step 2 Safe Reset in /mobile Safety tab to return to NORMAL.',
        openMobileResetLink: 'Open /mobile Safety Tab',
        latchedNotice: 'Sensor pin is SAFE, but fire latch remains active until an engineer signs Ack + Reset on /mobile.',
      },
      log: {
        title: 'Live Event Injection Log',
        subtitle: 'Bounded console trace (latest 40 commands) with HTTP status & timestamps',
        clearBtn: 'Clear Log',
        empty: 'No simulator commands injected yet. Trigger a frame, preset, or hardware event above.',
        entriesCount: 'entries',
        colTime: 'Time',
        colStatus: 'Status',
        colAction: 'Endpoint / Action',
        colDetail: 'Result',
      },
      keysModal: {
        title: 'Simulator Auth & Hardware Key',
        subtitle: 'Sign in with an Admin account for simulator settings, or set an optional X-Hardware-Key for protected edge ingestion.',
        adminKeyLabel: 'Admin Account Session (JWT)',
        adminKeyHint: 'Required for time-lapse multiplier & door-ajar threshold updates (PATCH /api/v1/simulator/settings).',
        adminKeyPlaceholder: 'BIO-1001 or admin@varguard.local',
        hardwareKeyLabel: 'Edge Hardware Key (X-Hardware-Key)',
        hardwareKeyHint: 'Optional — only needed if backend sets HARDWARE_API_KEY for POST /api/v1/hardware/*.',
        hardwareKeyPlaceholder: 'Enter X-Hardware-Key...',
        adminActive: 'Admin signed in',
        adminUnset: 'Admin not signed in',
        hardwareActive: 'Hardware Key set',
        hardwareUnset: 'Hardware Key unset',
        saveKeysBtn: 'Save & Apply',
        clearAllBtn: 'Sign Out / Clear',
        cancelBtn: 'Cancel',
        sessionStorageNote: 'Hardware keys are stored in sessionStorage only. Admin sessions use your unified VARGuard JWT.',
        authRequiredAdmin: 'Admin or Super Admin login is required to update simulator settings (401/403).',
        authRequiredHardware: 'Backend rejected hardware injection (401/403). Enter a valid X-Hardware-Key to continue.',
      },
    },
  },
  ar: {
    brand: {
      name: 'VARGuard',
      subtitle: 'نظام المراقبة والحماية الذكي للوحات المكثفات',
      shortSubtitle: 'تحسين معامل القدرة • اللوحة الذكية',
      tagline: 'واجهة المراقبة والحماية الصناعية للوحات الجهد المنخفض',
    },
    onboarding: {
      skip: 'تخطي',
      connecting: 'جاري الاتصال بلوحة التحكم...',
      syncingTelemetry: 'جاري مزامنة حالة صحة المكثفات والمفاعل...',
      verifyingSafety: 'جاري التحقق من منظومة الحماية من الحريق والدخول...',
      ready: 'تمت مزامنة جميع الأنظمة الفرعية',
      offlineStandby: 'الواجهة جاهزة — بانتظار نبض وحدة التحكم',
      version: 'واجهة صناعية v2.0 • IEC 60831',
      connectionErrorTitle: 'تعذر الاتصال بخادم اللوحة',
      connectionErrorSubtitle:
        'لم يتم تحميل بيانات الحالة الأولية للوحة. يرجى التحقق من تشغيل الخادم واتصال الشبكة.',
      retryButton: 'إعادة المحاولة',
    },
    topbar: {
      live: 'متصل مباشر',
      reconnecting: 'إعادة الاتصال',
      disconnected: 'غير متصل',
      hwOnline: 'وحدة التحكم متصلة',
      hwOffline: 'انقطاع البيانات',
      dayMode: 'نهاري',
      nightMode: 'ليلي',
      switchToDay: 'التبديل للوضع النهاري',
      switchToNight: 'التبديل للوضع الليلي',
      audioArmed: 'الصوت مفعل',
      audioMuted: 'الصوت مكتوم',
      replayIntro: 'إعادة العرض',
      coverMode: 'شاشة التوقف',
      timeLapse: 'محاكاة',
    },
    systemStatus: {
      NOMINAL: 'النظام يعمل بصورة طبيعية',
      MAINTENANCE_ATTENTION: 'مطلوب متابعة صيانة',
      CRITICAL_HEALTH: 'تحذير حرج لصحة المكونات',
      SECURITY_WARNING: 'تنبيه أمني لباب اللوحة',
      HARDWARE_OFFLINE: 'الاتصال مفقود / بيانات قديمة',
      FIRE_EMERGENCY: 'إنذار حريق طارئ',
    },
    watchdog: {
      title: 'الاتصال مفقود / بيانات قديمة',
      wsDisconnected: 'انقطع الاتصال المباشر بالخادم — جاري إعادة الاتصال تلقائياً.',
      lastUpdateAgo: 'آخر نبض منذ',
      noHeartbeatYet: 'لم يتم استلام نبض من وحدة التحكم بعد.',
      staleWarning: 'قد تكون القراءات المعروضة قديمة. يرجى فحص اتصال وحدة التحكم الطرفية.',
    },
    health: {
      sectionTitle: 'حالة صحة المكثفات والمفاعل المحدد للتوافقيات',
      sectionSubtitle: 'مؤشر الحالة الصحية المباشر (SoH) ونموذج الإجهاد الحراري والجهدي IEC 60831',
      capacitor: 'مكثف قدرة كهربائية',
      detunedReactor: 'المفاعل المحدد للتوافقيات',
      detunedReactor7: 'المفاعل المحدد للتوافقيات 7%',
      sohLabel: 'نسبة الصحة',
      rulLabel: 'العمر الافتراضي المتبقي',
      daysUnit: 'يوم',
      hoursUnit: 'ساعة',
      yearsUnit: 'سنة',
      energized: 'في الخدمة',
      standby: 'استعداد',
      stage: 'مرحلة',
      accelFactor: 'معدل التآكل',
      stress: {
        IDLE: 'خامل',
        NOMINAL: 'طبيعي',
        ELEVATED: 'مرتفع نسبياً',
        OVERSTRESS: 'إجهاد زائد',
        CRITICAL: 'حرج',
      },
    },
    telemetry: {
      sectionTitle: 'القياسات الكهربائية المباشرة',
      liveWaveform: 'منحنى الجهد الكهربائي والتيار',
      voltage: 'الجهد الكهربائي',
      current: 'التيار',
      powerFactor: 'معامل القدرة',
      frequency: 'تردد الشبكة',
      ambientTemp: 'حرارة اللوحة',
      thdVoltage: 'التشوه التوافقي',
      voltageAxis: 'الجهد (V)',
      currentAxis: 'التيار (A)',
      noSamples: 'بانتظار قراءات القياس المباشر...',
      samplesCount: 'قراءة',
      nominalRef: 'المرجع الاسمي 400V / 50Hz',
    },
    access: {
      sectionTitle: 'التحكم في الدخول والأمان',
      doorClosed: 'الباب مغلق ومؤمّن',
      doorOpen: 'الباب مفتوح',
      doorAjar: 'تحذير: الباب متروك مفتوحاً',
      unauthorizedAlert: 'محاولة دخول غير مصرح بها',
      unauthorizedSub: 'تم رفض بصمة غير مسجلة عند قفل باب اللوحة',
      currentlyInside: 'المهندس المتواجد حالياً',
      lastAuthorized: 'آخر دخول مصرح به',
      openDuration: 'مدة الفتح',
      openedAt: 'وقت الفتح',
      lastEvent: 'آخر حدث',
      biometricId: 'المعرّف الحيوي',
      noRecentEvents: 'لا توجد أحداث دخول مسجلة مؤخراً.',
      cabinetSecured: 'باب اللوحة مغلق ومؤمّن عبر الحساس المغناطيسي',
      latchRequired: 'تجاوز الباب مدة الفتح المسموحة — يرجى الإغلاق والتأمين فوراً',
      recentActivity: 'آخر السجلات',
    },
    maintenance: {
      sectionTitle: 'الصيانة الدورية',
      statusOk: 'ضمن الجدول',
      statusDueSoon: 'موعد قريب',
      statusOverdue: 'صيانة متأخرة',
      daysRemaining: 'الأيام المتبقية',
      daysOverdue: 'أيام التأخير',
      operatingHours: 'ساعات التشغيل',
      nextServiceDate: 'موعد الصيانة القادمة',
      lastServiceDate: 'آخر صيانة منفذة',
      cycleProgress: 'تقدم دورة التشغيل',
    },
    cover: {
      tapToWake: 'المس الشاشة أو اضغط أي مفتاح للدخول إلى لوحة المراقبة',
      panelLabel: 'رقم اللوحة',
      locationLabel: 'الموقع',
      standbyReady: 'المراقبة والحماية نشطة في الخلفية',
      enterHmi: 'فتح لوحة المراقبة',
    },
    fire: {
      criticalBanner: 'إنذار حريق طارئ — مطلوب تدخل فوري',
      emergencyHeading: 'تم رصد حريق داخل لوحة المكثفات',
      acknowledgedHeading: 'تم استلام إنذار الحريق — الإنذار مقفل أمنياً',
      evacuateInstruction:
        'افصل التغذية الرئيسية فوراً، واتبع إجراءات السلامة للحرائق الكهربائية، ثم أكد استلام الإنذار عبر تطبيق المهندسين.',
      acknowledgedInstruction:
        'تم إسكات الصفارة بواسطة المهندس المسؤول. يبقى الإنذار مقفلاً حتى يزول الخطر من الحساس ويتم تنفيذ إعادة الضبط الآمن.',
      zone: 'المنطقة المتضررة',
      smokeLevel: 'كثافة الدخان',
      triggeredAt: 'وقت الانطلاق',
      acknowledgedBy: 'تم التأكيد بواسطة',
      acknowledgedAt: 'وقت التأكيد',
      sensorStatus: 'حالة حساس الحريق الفعلي',
      sensorHigh: 'الحساس لا يزال في حالة خطر (HIGH)',
      sensorSafe: 'الحساس آمن — بانتظار إعادة الضبط من تطبيق المهندس',
      awaitingMobileAck: 'شاشة اللوحة للعرض فقط • يرجى التأكيد من تطبيق المهندسين',
      awaitingMobileReset: 'شاشة اللوحة للعرض فقط • يرجى إتمام إعادة الضبط من تطبيق المهندسين',
      muteSiren: 'كتم الصفارة محلياً',
      unmuteSiren: 'تفعيل صوت الصفارة',
      sirenMuted: 'الصفارة مكتومة محلياً',
      sirenActive: 'صفارة الإنذار نشطة',
      autoplayBlocked: 'قام المتصفح بحظر التشغيل التلقائي لصوت الإنذار.',
      enableSirenNow: 'اضغط لتفعيل صفارة الإنذار فوراً',
      readOnlyKioskNote: 'قفل أمان صناعي: لا يمكن إغلاق إنذار الحريق من شاشة اللوحة.',
    },
    nav: {
      kiosk: 'شاشة اللوحة',
      mobile: 'تطبيق المهندسين',
      simulator: 'محاكي المختبر',
    },
    placeholder: {
      mobileTitle: 'تطبيق المهندسين (PWA)',
      mobileBadge: 'مجدول للمرحلة الثالثة (Milestone 3)',
      mobileDesc:
        'تطبيق متكامل للمهندسين المعتمدين — إدارة البصمات وملفات المهندسين، تعديل بيانات المواصفات القياسية للمكثفات والمفاعل، توثيق استبدال المكونات والصيانة الدورية، وتأكيد أو إعادة ضبط إنذار الحريق بخطوتين مع إشعارات فورية.',
      mobileFeatures: [
        'إشعارات فورية وسجل حوادث مباشر',
        'تأكيد وإعادة ضبط إنذار الحريق بخطوتين موثقتين',
        'تحرير بيانات المواصفات (Datasheet) وتوثيق الاستبدال',
        'إدارة المهندسين والصور الشخصية وسجل الدخول',
      ],
      simTitle: 'محاكي العتاد والإجهاد الكهربائي',
      simBadge: 'مجدول للمرحلة الرابعة (Milestone 4)',
      simDesc:
        'منصة محاكاة تفاعلية تحاكي وحدة Raspberry Pi للعروض الحية أمام لجنة المناقشة — حقن ارتفاع الجهد والتوافقيات وتسريع التقادم الزمني وأحداث الدخول الحيوي واختبار قفل إنذار الحريق.',
      simFeatures: [
        'مضاعف تسريع العمر الافتراضي (من 1× حتى 100,000×)',
        'حقن مباشر للجهد والتيار والتشوه التوافقي والحرارة',
        'سيناريوهات الدخول المصرح وغير المصرح وترك الباب مفتوحاً',
        'اختبار إشارة حساس الحريق (HIGH / SAFE) وتأكيد القفل',
      ],
      backToKiosk: 'العودة إلى شاشة اللوحة',
    },
    errorBoundary: {
      title: 'مطلوب استعادة شاشة المراقبة',
      subtitle: 'حدث خطأ غير متوقع في عرض الواجهة. تظل منظومة المراقبة والحماية نشطة على الخادم.',
      reloadButton: 'إعادة تحميل الواجهة الصناعية',
      detailsLabel: 'التفاصيل التقنية',
    },
    mobile: {
      appTitle: 'تطبيق المهندسين',
      tabs: {
        overview: 'نظرة عامة',
        alerts: 'التنبيهات',
        assets: 'المكونات',
        engineers: 'الفريق',
        manageTeam: 'إدارة الفريق',
        myTeam: 'فريقي',
        safety: 'السلامة',
      },
      roles: {
        SUPER_ADMIN: 'مدير عام',
        ADMIN: 'مدير فريق',
        ENGINEER: 'مهندس',
      },
      login: {
        pageTitle: 'تسجيل الدخول — VARGuard',
        pageSubtitle: 'سجّل الدخول باستخدام معرّف البصمة أو البريد الإلكتروني للوصول إلى تطبيق المهندسين.',
        identifierLabel: 'معرّف البصمة أو البريد الإلكتروني',
        identifierPlaceholder: 'BIO-1001 أو name@varguard.local',
        passwordLabel: 'كلمة المرور',
        passwordPlaceholder: 'أدخل كلمة المرور',
        signInBtn: 'تسجيل الدخول',
        signingInBtn: 'جاري تسجيل الدخول...',
        missingFieldsError: 'يرجى إدخال معرّف البصمة أو البريد الإلكتروني وكلمة المرور.',
        invalidCredentialsError: 'بيانات الدخول غير صحيحة. تحقق من المعرّف وكلمة المرور.',
        inactiveAccountError: 'هذا الحساب معطّل. يرجى التواصل مع المدير.',
        backToKiosk: 'العودة إلى شاشة اللوحة',
        secureBadge: 'نظام الصلاحيات الموحّد • محمي بـ JWT',
      },
      profile: {
        title: 'ملفي الشخصي',
        subtitle: 'إدارة صورتك الشخصية ورقم الهاتف وكلمة المرور.',
        coreIdentityTitle: 'البيانات الأساسية (مقفلة إدارياً)',
        coreIdentityLockedHint: 'البيانات الأساسية للعرض فقط ولا يمكن تعديلها إلا بواسطة المدير.',
        photoSectionTitle: 'الصورة الشخصية',
        changePhotoBtn: 'اختيار صورة جديدة',
        uploadPhotoBtn: 'رفع الصورة',
        contactSectionTitle: 'بيانات التواصل',
        phoneLabel: 'رقم الهاتف',
        phonePlaceholder: '+20 100 ...',
        savePhoneBtn: 'حفظ الرقم',
        phoneSavedSuccess: 'تم تحديث رقم الهاتف بنجاح.',
        photoSavedSuccess: 'تم تحديث الصورة الشخصية بنجاح.',
        securitySectionTitle: 'تغيير كلمة المرور',
        currentPasswordLabel: 'كلمة المرور الحالية',
        newPasswordLabel: 'كلمة المرور الجديدة',
        confirmPasswordLabel: 'تأكيد كلمة المرور الجديدة',
        updatePasswordBtn: 'تحديث كلمة المرور',
        passwordMismatchError: 'كلمة المرور الجديدة وتأكيدها غير متطابقتين.',
        passwordTooShortError: 'يجب أن تتكون كلمة المرور الجديدة من 6 أحرف على الأقل.',
        passwordSavedSuccess: 'تم تغيير كلمة المرور بنجاح.',
        logoutBtn: 'تسجيل الخروج',
      },
      header: {
        myProfile: 'ملفي الشخصي',
        logout: 'خروج',
        quickSwitch: 'تبديل العرض',
        openKiosk: 'شاشة اللوحة',
        openSimulator: 'المحاكي',
      },
      auth: {
        permissionDenied: 'ليست لديك الصلاحية الكافية لتنفيذ هذا الإجراء.',
        sessionExpired: 'انتهت صلاحية الجلسة. يرجى تسجيل الدخول مجدداً.',
        signedInAs: 'الحساب المسجّل حالياً',
        openProfileBtn: 'ملفي الشخصي',
        logoutBtn: 'تسجيل الخروج',
        adminRequiredHint: 'يتطلب صلاحية مدير أو مدير عام.',
        respondingAsLabel: 'المهندس المستجيب (توثيق تلقائي)',
      },
      fireStrip: {
        activeTitle: 'إنذار حريق نشط',
        acknowledgedTitle: 'إنذار حريق مقفل أمنياً',
        openFireControl: 'فتح التحكم بالحريق',
        sensorHighShort: 'الحساس HIGH',
        sensorSafeShort: 'الحساس آمن',
        zoneFallback: 'حجرة المكثفات الرئيسية',
      },
      toast: {
        dismiss: 'إغلاق',
        viewAlerts: 'عرض',
      },
      overview: {
        systemHealthTitle: 'الحالة العامة للوحة',
        liveKpisTitle: 'القياسات الكهربائية المباشرة',
        componentHealthTitle: 'صحة المكثفات والمفاعل',
        viewAllAssets: 'كل المكونات',
        doorStatusTitle: 'حالة باب اللوحة',
        maintenanceSummaryTitle: 'الصيانة الدورية',
        viewSafety: 'السلامة والصيانة',
        viewAccessLog: 'سجل الدخول',
        tapToInspect: 'اضغط على أي مكون لتعديل بياناته أو توثيق استبداله',
        noTelemetryYet: 'بانتظار قراءات القياس المباشر...',
        liveClock: 'توقيت المحطة',
        facility: 'المنشأة',
        location: 'الموقع',
      },
      alerts: {
        segmentNotifications: 'الإشعارات',
        segmentAccessLog: 'سجل الدخول',
        filterAll: 'الكل',
        filterUnread: 'غير مقروء',
        filterCritical: 'حرج',
        filterFire: 'حريق',
        filterHealth: 'الصحة',
        filterSecurity: 'الأمان',
        filterMaintenance: 'الصيانة',
        markAllRead: 'تحديد الكل كمقروء',
        markingAll: 'جاري التحديث...',
        unreadLabel: 'جديد',
        readLabel: 'مقروء',
        emptyNotifications: 'لا توجد إشعارات مطابقة للتصفية الحالية.',
        emptyAccessLogs: 'لا توجد سجلات دخول مسجلة حتى الآن.',
        refresh: 'تحديث',
        justNow: 'الآن',
        minutesAgo: 'د مضت',
        hoursAgo: 'س مضت',
        daysAgo: 'ي مضت',
        pushTitle: 'الإشعارات الفورية بالخلفية',
        pushEnabled: 'مفعّلة',
        pushNotEnabled: 'غير مفعّلة',
        pushBlocked: 'محظورة',
        pushHttpsRequired: 'يتطلب HTTPS على الشبكة',
        pushServerDisabled: 'بث مباشر داخل التطبيق',
        pushHttpsDesc: 'إشعارات المتصفح بالخلفية تتطلب اتصال HTTPS أو localhost. تبقى التنبيهات الحية نشطة داخل التطبيق عبر الاتصال المباشر.',
        pushBlockedDesc: 'تم حظر الإشعارات من إعدادات المتصفح. يرجى السماح بالإشعارات لهذا الموقع لاستقبال التنبيهات.',
        pushServerDisabledDesc: 'مفاتيح VAPID غير مفعّلة على الخادم حالياً. التنبيهات الفورية تعمل مباشرة داخل التطبيق.',
        pushReadyDesc: 'اشترك بهذا الجهاز لاستقبال تنبيهات الحريق والأمان وصحة المكونات حتى عند تصغير التطبيق.',
        pushActiveDesc: 'هذا الجهاز مشترك ويستقبل الإشعارات الفورية بالخلفية من اللوحة.',
        enablePushBtn: 'تفعيل الإشعارات',
        disablePushBtn: 'إلغاء الاشتراك',
        pushWorking: 'جاري التحديث...',
        eventTypes: {
          AUTHORIZED_OPEN: 'فتح مصرح به',
          PANEL_CLOSED: 'إغلاق الباب',
          DOOR_AJAR: 'الباب متروك مفتوحاً',
          UNAUTHORIZED_ATTEMPT: 'محاولة غير مصرح بها',
        },
        unauthorizedUnknown: 'شخص غير معرّف',
        unrecognizedCredential: 'معرّف بصمة مرفوض',
        durationLabel: 'المدة',
        methodLabel: 'الوسيلة',
      },
      assets: {
        sectionSubtitle: 'نموذج العمر الحراري والجهدي IEC 60831 وبيانات المواصفات القياسية',
        editDatasheet: 'تعديل المواصفات',
        logReplacement: 'توثيق استبدال',
        ratedVoltage: 'الجهد المقنن',
        ratedCurrent: 'التيار المقنن',
        capacitance: 'السعة الكهربائية',
        reactivePower: 'القدرة غير الفعالة',
        inductance: 'الحث الكهربائي',
        detuningFactor: 'نسبة التخميد',
        expectedLife: 'العمر الافتراضي',
        ratedTemp: 'حرارة التشغيل المقننة',
        maxOvervoltage: 'حد زيادة الجهد',
        maxOvercurrent: 'حد زيادة التيار',
        voltageExponent: 'أس إجهاد الجهد (n)',
        currentExponent: 'أس إجهاد التيار (m)',
        thermalDoubling: 'معامل التضاعف الحراري ΔT',
        thdLimit: 'حد التشوه التوافقي',
        consumedLife: 'العمر المستهلك',
        lastReplaced: 'آخر استبدال',
        neverReplaced: 'الوحدة الأصلية من المصنع',
        datasheetModalTitle: 'تعديل بيانات المواصفات القياسية',
        componentName: 'اسم المكون',
        manufacturer: 'الشركة المصنّعة',
        modelNumber: 'رقم الطراز',
        stageNumber: 'رقم المرحلة',
        basicSpecs: 'بيانات التعريف',
        electricalRatings: 'القيم الكهربائية المقننة',
        stressModelParams: 'معاملات نموذج التقادم IEC 60831',
        saveChanges: 'حفظ المواصفات',
        saving: 'جاري الحفظ...',
        cancel: 'إلغاء',
        replaceModalTitle: 'توثيق استبدال مكون بتوقيع المهندس',
        replaceWarningTitle: 'تنبيه إعادة ضبط عداد الصحة',
        replaceWarningBody: 'توثيق الاستبدال الفعلي سيعيد نسبة الصحة (SoH) فوراً إلى 100.0% وعدد ساعات الاستهلاك إلى 0، مع تسجيل توقيع المهندس في سجل الصيانة.',
        signingEngineer: 'المهندس المعتمد',
        selectEngineer: 'اختر المهندس...',
        signatureLabel: 'توقيع المهندس',
        signaturePlaceholder: 'اكتب الاسم الكامل للتوقيع',
        newUnitSpecLabel: 'طراز / الرقم التسلسلي للوحدة الجديدة',
        newUnitSpecPlaceholder: 'مثال: EPCOS B25673A4252A — S/N 2026-041',
        notesLabel: 'ملاحظات الاستبدال',
        notesPlaceholder: 'اكتب تفاصيل فصل التغذية والتفريغ وفحص عزم الربط والتركيب...',
        confirmReplaceCheck: 'أؤكد أنه تم استبدال الوحدة فعلياً ومطابقتها للمواصفات القياسية وإحكام ربط الأطراف.',
        confirmReplaceBtn: 'توقيع وإعادة الصحة إلى 100%',
        replacing: 'جاري التوثيق...',
        noActiveEngineers: 'لا يوجد مهندسون نشطون حالياً. يرجى تفعيل مهندس من تبويب المهندسين أولاً.',
        savedSuccess: 'تم حفظ مواصفات المكون ومزامنتها بنجاح.',
        replacedSuccess: 'تم توثيق الاستبدال وإعادة نسبة الصحة إلى 100%.',
        validationPositive: 'يجب إدخال رقم صالح أكبر من الصفر.',
        validationRange: 'القيمة خارج الحدود الهندسية المسموحة.',
        validationRequired: 'هذا الحقل مطلوب.',
        validationMinChars: 'يجب إدخال حرفين غير فارغين على الأقل.',
        validationSelectEngineer: 'يرجى اختيار المهندس المعتمد للتوقيع.',
        validationConfirmCheck: 'يرجى تأكيد إتمام الاستبدال الفعلي قبل الحفظ.',
      },
      engineers: {
        searchPlaceholder: 'بحث بالاسم أو الصلاحية أو الفريق أو معرّف البصمة...',
        addEngineer: 'إضافة مهندس',
        editEngineer: 'تعديل',
        uploadPhoto: 'الصورة',
        activate: 'تفعيل',
        deactivate: 'إيقاف',
        deleteEngineer: 'حذف',
        activeBadge: 'نشط',
        inactiveBadge: 'معطّل',
        adminBadge: 'مدير',
        operatorBadge: 'مهندس',
        biometricId: 'معرّف البصمة',
        fullName: 'الاسم الكامل',
        role: 'مستوى الصلاحية',
        team: 'الفريق',
        department: 'القسم',
        email: 'البريد الإلكتروني',
        phone: 'رقم الهاتف',
        initialPassword: 'كلمة المرور الأولية',
        resetPasswordOptional: 'إعادة تعيين كلمة المرور',
        passwordPlaceholder: '6 أحرف على الأقل',
        passwordMinHint: 'يجب أن تتكون كلمة المرور من 6 أحرف على الأقل.',
        adminToggle: 'صلاحيات المدير',
        activeToggle: 'حساب نشط وصلاحية دخول حيوي',
        manageTeamTitle: 'إدارة الفريق',
        manageTeamSubtitle: 'تسجيل المهندسين وتحديد الفرق والصلاحيات والتحكم في الدخول الحيوي.',
        myTeamTitle: 'فريقي',
        myTeamReadOnlyHint: 'دليل للقراءة فقط لأعضاء فريقك المخصّص.',
        adminRoleRestrictedHint: 'يمكن للمدير إنشاء أو تعديل حسابات المهندسين فقط.',
        emptySearch: 'لا يوجد أعضاء مطابقون لعبارة البحث.',
        emptyList: 'لا يوجد أعضاء مسجلون حتى الآن.',
        createModalTitle: 'إضافة عضو جديد للفريق',
        editModalTitle: 'تعديل بيانات العضو',
        saveBtn: 'حفظ التعديلات',
        createBtn: 'إنشاء الحساب',
        savingBtn: 'جاري الحفظ...',
        photoModalTitle: 'تحديث الصورة الشخصية',
        choosePhotoBtn: 'اختيار صورة (JPG / PNG / WebP)',
        photoHint: 'الصيغ المدعومة: JPEG أو PNG أو WebP — بحد أقصى 2 ميجابايت.',
        uploadPhotoBtn: 'رفع الصورة',
        uploadingBtn: 'جاري الرفع...',
        photoTooLarge: 'حجم الصورة يتجاوز الحد الأقصى المسموح به (2 ميجابايت).',
        photoInvalidType: 'صيغة الملف غير مدعومة. يرجى اختيار JPEG أو PNG أو WebP.',
        deleteConfirmTitle: 'حذف الحساب',
        deleteConfirmBody: 'هل تريد إزالة هذا الحساب من النظام وقائمة الدخول المعتمد؟ ستبقى سجلات الدخول التاريخية محفوظة.',
        confirmDeleteBtn: 'تأكيد الحذف',
        deletingBtn: 'جاري الحذف...',
        duplicateBiometricError: 'معرّف البصمة أو البريد الإلكتروني مسجل بالفعل لحساب آخر.',
        lastAdminError: 'لا يمكن إيقاف أو حذف أو تخفيض صلاحية آخر مدير عام نشط في النظام.',
        createdSuccess: 'تم إنشاء الحساب بنجاح.',
        updatedSuccess: 'تم تحديث بيانات الحساب.',
        photoUpdatedSuccess: 'تم تحديث الصورة الشخصية بنجاح.',
        deletedSuccess: 'تم حذف الحساب.',
        countLabel: 'أعضاء',
      },
      safety: {
        fireSectionTitle: 'التحكم بقفل السلامة من الحريق',
        fireNormalTitle: 'منظومة الحماية من الحريق طبيعية',
        fireNormalDesc: 'لا يوجد إنذار حريق نشط. إشارة حساس الحريق آمنة ولا توجد إنذارات مقفلة.',
        sensorSafeNormal: 'الحساس آمن (الوضع الطبيعي)',
        fireActiveTitle: 'إنذار حريق طارئ نشط — الصفارة تعمل',
        fireAcknowledgedTitle: 'تم استلام الإنذار — مقفل بانتظار إعادة الضبط',
        tapToEnableSiren: 'اضغط لتفعيل صفارة الإنذار',
        sirenBlockedHint: 'قام متصفح الهاتف بحظر التشغيل التلقائي لصوت صفارة الإنذار.',
        step1Title: 'الخطوة 1 — تأكيد استلام الطوارئ',
        step1Desc: 'تُسكت صفارة شاشة اللوحة وتوثق المهندس المستجيب، مع بقاء الإنذار مقفلاً حتى التحقق الكامل.',
        step2Title: 'الخطوة 2 — إعادة الضبط الآمن للنظام',
        step2Desc: 'تُعيد منظومة الحريق إلى الوضع الطبيعي فقط بعد عودة إشارة الحساس الفعلي إلى الوضع الآمن.',
        acknowledgeBtn: 'تأكيد الاستلام وإسكات الصفارة',
        acknowledging: 'جاري التأكيد...',
        safeResetBtn: 'تأكيد إعادة الضبط الآمن للوضع الطبيعي',
        resetting: 'جاري إعادة الضبط...',
        interlockBlockedTitle: 'قفل الأمان المادي مفعّل',
        interlockBlockedDesc: 'إشارة حساس الحريق الفعلي لا تزال مرتفعة (HIGH) — يجب زوال العطل قبل تنفيذ إعادة الضبط الآمن.',
        interlockNeedAck: 'يجب تأكيد استلام الإنذار النشط أولاً قبل فتح خيار إعادة الضبط الآمن.',
        confirmSafeCheck: 'أؤكد أنني فحصت حجرة اللوحة ميدانياً وتحققت من عدم وجود أي حريق أو دخان.',
        ackNotesPlaceholder: 'ملاحظة اختيارية للاستجابة (مثال: تم فصل المغذي وجاري فحص الخلية B2)...',
        resetNotesPlaceholder: 'ملخص الفحص الميداني (حرفان على الأقل، مثال: تم فحص اللوحة والتأكد من الأمان)...',
        lastResetBy: 'آخر إعادة ضبط بواسطة',
        lastResetAt: 'توقيت آخر إعادة ضبط',
        fireHistoryTitle: 'سجل أحداث إنذار الحريق',
        noFireEvents: 'لا توجد أحداث حريق مسجلة.',
        ackSuccess: 'تم تأكيد استلام إنذار الحريق وإسكات صفارة اللوحة.',
        resetSuccess: 'تمت إعادة ضبط منظومة الحريق بأمان إلى الوضع الطبيعي.',
        maintenanceSectionTitle: 'الصيانة الوقائية الدورية',
        logMaintenanceBtn: 'توثيق صيانة منجزة',
        configureScheduleBtn: 'إعداد جدول الصيانة',
        scheduleIntervalDays: 'الفترة الزمنية (بالأيام)',
        scheduleIntervalHours: 'حد ساعات التشغيل',
        maintenanceHistoryTitle: 'دفتر سجل الصيانة',
        noMaintenanceLogs: 'لا توجد سجلات صيانة مسجلة حتى الآن.',
        completeModalTitle: 'توثيق إتمام الصيانة الدورية',
        scheduleModalTitle: 'تعديل جدول الصيانة الوقائية',
        maintenanceType: 'نوع الصيانة',
        typeRoutine: 'صيانة وقائية دورية',
        typeCorrective: 'صيانة تصحيحية',
        checklistLabel: 'قائمة الفحص الفني',
        checklistItems: [
          'فحص عزم ربط القضبان والأطراف الكهربائية',
          'فحص أجسام المكثفات (خلوها من الانتفاخ أو التسريب)',
          'فحص التصوير الحراري وعدم وجود نقاط ساخنة',
          'تنظيف مراوح التبريد وفلاتر التهوية',
          'فحص عزل وخلوص المفاعل المحدد للتوافقيات',
        ],
        maintenanceNotesPlaceholder: 'سجّل ملاحظات الفحص وقيم عزم الربط أو الإجراءات التصحيحية المنفذة...',
        submitMaintenanceBtn: 'توقيع وإعادة ضبط دورة الصيانة',
        submittingBtn: 'جاري الحفظ...',
        saveScheduleBtn: 'حفظ الجدول',
        maintenanceLoggedSuccess: 'تم توثيق الصيانة وإعادة ضبط دورة الصيانة الدورية.',
        scheduleUpdatedSuccess: 'تم تحديث جدول الصيانة بنجاح.',
        preferencesTitle: 'إعدادات التطبيق والجلسة',
        themeLabel: 'مظهر العرض',
        languageLabel: 'لغة الواجهة',
        operatorAuthLabel: 'مفتاح صلاحية المشغّل',
        workspaceViewsLabel: 'واجهات النظام',
        componentReplacementTag: 'استبدال مكون',
        routineTag: 'صيانة دورية',
        correctiveTag: 'صيانة تصحيحية',
      },
      common: {
        retry: 'إعادة المحاولة',
        close: 'إغلاق',
        cancel: 'إلغاء',
        loading: 'جاري التحميل...',
        optional: 'اختياري',
        dismiss: 'تجاهل',
      },
    },
    simulator: {
      pageTitle: 'مختبر محاكاة العتاد والإجهاد',
      pageSubtitle: 'وحدة Raspberry Pi افتراضية للعروض الحية أمام لجنة المناقشة',
      topbar: {
        openKiosk: 'فتح شاشة اللوحة',
        openMobile: 'فتح تطبيق المهندسين',
        keysBtn: 'مفاتيح API',
        keysUnlocked: 'المفاتيح مفعّلة',
        keysLocked: 'مفاتيح المختبر',
        keysPartial: 'مفتاح واحد مفعّل',
      },
      ribbon: {
        systemStatus: 'حالة النظام',
        fireState: 'قفل الحريق',
        gpioPin: 'حساس GPIO',
        pinHigh: 'خطر HIGH',
        pinSafe: 'آمن SAFE',
        doorState: 'باب اللوحة',
        agingSpeed: 'سرعة التقادم',
        componentSoh: 'صحة المكونات وحالة الإجهاد المباشرة',
        fireNormal: 'طبيعي',
        fireActive: 'نشط',
        fireAcknowledged: 'تم الاستلام',
      },
      telemetry: {
        title: 'محرك قياسات ونبض وحدة Raspberry Pi الافتراضية',
        subtitle: 'يبث قراءات IEC 60831 الموثقة ونبض الاتصال المباشر إلى /api/v1/hardware/*',
        liveLoop: 'بث القياسات المباشر (2ث)',
        liveLoopDesc: 'يرسل قراءات اللوحة والمكونات تلقائياً كل ثانيتين',
        heartbeatLoop: 'نبض الاتصال (5ث)',
        heartbeatLoopDesc: 'يرسل إشارة بقاء مستقلة للوحدة الطرفية كل 5 ثوانٍ',
        microJitter: 'تذبذب قياس واقعي',
        sendSingleFrame: 'إرسال إطار واحد',
        sendSingleHeartbeat: 'إرسال نبض واحد',
        simulateDisconnect: 'محاكاة انقطاع Raspberry Pi',
        resumeRpiLink: 'استعادة اتصال الوحدة',
        disconnectCountdown: 'العد التنازلي لانقطاع المراقبة',
        disconnectOfflineReached: 'تم تفعيل حالة انقطاع العتاد / بيانات قديمة',
        disconnectHint: 'يوقف بث القياسات والنبض معاً لإظهار تنبيه انقطاع الاتصال على شاشة اللوحة وتطبيق المهندسين.',
        presetsTitle: 'سيناريوهات العرض السريع للجنة المناقشة',
        presets: {
          nominal: {
            title: 'حمل معملي طبيعي',
            desc: '400V • 50Hz • PF 0.97 • 32°C • THD 2.1% • 1×',
          },
          overvoltage: {
            title: 'ارتفاع جهد وموجة حر',
            desc: '455V • 62°C • THD 8.5% ← إجهاد زائد / حرج',
          },
          harmonics: {
            title: 'تشوه توافقي شديد',
            desc: '415V • 52°C • THD 13.5% ← إجهاد المفاعل والمكثفات',
          },
          stage1Fault: {
            title: 'عطل مكثف المرحلة 1',
            desc: 'تيار وحرارة مرتفعة على CAP-01 فقط مع بقاء البقية طبيعية',
          },
        },
        slidersTitle: 'منزلقات القياسات الكهربائية والحرارية',
        lineVoltage: 'جهد الخط',
        totalCurrent: 'التيار الكلي',
        powerFactor: 'معامل القدرة',
        gridFrequency: 'تردد الشبكة',
        ambientTemp: 'حرارة هواء اللوحة',
        thdVoltage: 'التشوه التوافقي THD-V',
        componentsTitle: 'تبديل المراحل وإزاحات الإجهاد الفردية',
        componentsHint: 'قم بتشغيل أو فصل كل مرحلة، أو احقن إزاحة حرارية/تيارية لوحدة محددة دون التأثير على غيرها.',
        energizedLabel: 'في الخدمة',
        standbyLabel: 'مفصول',
        tempOffset: 'إزاحة الحرارة',
        currentOffset: 'إزاحة التيار',
        resetOffsets: 'تصفير الإزاحات',
        framesSent: 'الإطارات',
        heartbeatsSent: 'النبضات',
        running: 'يعمل',
        paused: 'متوقف',
      },
      timelapse: {
        title: 'مسرّع التقادم الزمني لصحة المكونات',
        subtitle: 'تسريع استهلاك العمر العازلي والحراري IEC 60831 عبر PATCH /api/v1/simulator/settings',
        activeMultiplier: 'المضاعف النشط',
        pauseLabel: 'إيقاف مؤقت',
        realTimeLabel: 'الزمن الحقيقي',
        acceleratedWarning: 'التقادم المتسارع مفعّل — تنخفض نسبة الصحة وتتقدم ساعات التشغيل بسرعة عالية!',
        resetToOne: 'إعادة إلى 1×',
        updating: 'جاري المزامنة...',
      },
      access: {
        title: 'محاكي الدخول الحيوي وترك الباب مفتوحاً',
        subtitle: 'حقن أحداث حساس الباب المغناطيسي ومحاولات الدخول عبر POST /api/v1/hardware/access',
        selectEngineer: 'المهندس المسجّل',
        loadingEngineers: 'جاري تحميل قائمة المهندسين...',
        noEngineers: 'لا يوجد مهندسون نشطون',
        reloadEngineers: 'تحديث',
        authMethod: 'وسيلة التحقق',
        authorizedOpenBtn: 'فتح الباب (مصرح به)',
        closeLatchBtn: 'إغلاق وتأمين الباب',
        unauthorizedSectionTitle: 'محاولة دخول غير مصرح بها',
        unknownIdLabel: 'معرّف بصمة غير مسجّل',
        unknownIdPlaceholder: 'BIO-INTRUDER-999',
        unauthorizedBtn: 'حقن محاولة غير مصرح بها',
        unauthorizedZeroAttribNote: 'يتحقق من عدم نسب المحاولة لأي مهندس مسجّل في تنبيهات اللوحة والتطبيق.',
        doorAjarHelperTitle: 'مساعد عرض إنذار الباب المفتوح السريع',
        doorAjarCurrentThreshold: 'الحد الزمني النشط',
        setDemo10sBtn: 'ضبط للعرض (10ث)',
        restore300sBtn: 'استعادة الافتراضي (300ث)',
        doorAjarCountdownHint: 'اضبط الحد على 10 ثوانٍ ثم اضغط «فتح الباب» لمشاهدة تفعيل DOOR_AJAR مباشرة.',
      },
      fire: {
        title: 'محاكي طرف حساس الحريق المادي (GPIO HIGH / SAFE)',
        subtitle: 'اختبار قفل السلامة الصناعي للحريق عبر POST /api/v1/hardware/fire-alarm',
        zoneLabel: 'المنطقة المتضررة داخل اللوحة',
        zonePlaceholder: 'Main Capacitor Compartment',
        smokeDensityLabel: 'كثافة الدخان المحاكاة',
        triggerHighBtn: 'تفعيل حساس الحريق (GPIO HIGH)',
        clearSafeBtn: 'إزالة إشارة الحساس (GPIO SAFE)',
        interlockGuideTitle: 'تسلسل العرض الميداني لقفل السلامة (3 خطوات)',
        step1Title: '1. تفعيل GPIO HIGH',
        step1Desc: 'يطلق شاشة الطوارئ الحمراء غير القابلة للإغلاق مع الصفارة في /kiosk وشريط الطوارئ في /mobile.',
        step2Title: '2. إعادة الحساس إلى GPIO SAFE',
        step2Desc: 'يزيل إشارة الحساس المادي فقط — يبقى القفل الصناعي محتفظاً بالإنذار في حالة ACTIVE أو ACKNOWLEDGED.',
        step3Title: '3. تأكيد وإعادة ضبط المهندس',
        step3Desc: 'أكمل الخطوة 1 (تأكيد الاستلام) والخطوة 2 (إعادة الضبط الآمن) في تبويب السلامة بـ /mobile للعودة إلى NORMAL.',
        openMobileResetLink: 'فتح تبويب السلامة في /mobile',
        latchedNotice: 'الحساس عاد إلى SAFE، لكن الإنذار سيبقى مقفلاً حتى يكمل المهندس التأكيد وإعادة الضبط في /mobile.',
      },
      log: {
        title: 'سجل حقن الأحداث المباشر',
        subtitle: 'سجل طرفي محدود (آخر 40 أمراً) يعرض حالة HTTP والوقت الدقيق',
        clearBtn: 'مسح السجل',
        empty: 'لم يتم حقن أي أوامر محاكاة بعد. أرسل إطار قياس أو فعّل سيناريو من الأعلى.',
        entriesCount: 'سجل',
        colTime: 'الوقت',
        colStatus: 'الحالة',
        colAction: 'النقطة / الإجراء',
        colDetail: 'النتيجة',
      },
      keysModal: {
        title: 'مصادقة المحاكي ومفتاح العتاد',
        subtitle: 'سجّل الدخول بحساب مدير لتعديل إعدادات المحاكي، أو أدخل مفتاح X-Hardware-Key الاختياري لحقن العتاد.',
        adminKeyLabel: 'جلسة المدير (JWT)',
        adminKeyHint: 'مطلوبة لتحديث مضاعف التقادم الزمني وحد الباب المفتوح (PATCH /api/v1/simulator/settings).',
        adminKeyPlaceholder: 'BIO-1001 أو admin@varguard.local',
        hardwareKeyLabel: 'مفتاح العتاد الطرفي (X-Hardware-Key)',
        hardwareKeyHint: 'اختياري — يُستخدم فقط إذا فعّل الخادم HARDWARE_API_KEY على POST /api/v1/hardware/*.',
        hardwareKeyPlaceholder: 'أدخل مفتاح X-Hardware-Key...',
        adminActive: 'تم تسجيل دخول المدير',
        adminUnset: 'المدير غير مسجّل',
        hardwareActive: 'مفتاح العتاد مفعّل',
        hardwareUnset: 'مفتاح العتاد غير محدد',
        saveKeysBtn: 'حفظ وتطبيق',
        clearAllBtn: 'تسجيل الخروج / مسح',
        cancelBtn: 'إلغاء',
        sessionStorageNote: 'يُحفظ مفتاح العتاد في sessionStorage فقط، وتعتمد جلسة المدير على نظام الدخول الموحد.',
        authRequiredAdmin: 'يتطلب تعديل إعدادات المحاكي تسجيل دخول مدير أو مدير عام (401/403).',
        authRequiredHardware: 'رفض الخادم حقن بيانات العتاد (401/403). أدخل مفتاح X-Hardware-Key صالحاً للمتابعة.',
      },
    },
  },
};
