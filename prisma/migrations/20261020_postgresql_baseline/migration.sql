-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateTable
CREATE TABLE "Brand" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "color" TEXT NOT NULL,
    "isIndependents" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "Brand_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Station" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "brandId" TEXT,
    "gouvernorat" TEXT NOT NULL,
    "delegation" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "lat" DOUBLE PRECISION NOT NULL,
    "lng" DOUBLE PRECISION NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "traffic" INTEGER NOT NULL DEFAULT 0,
    "open24" BOOLEAN NOT NULL DEFAULT false,
    "open7j" BOOLEAN NOT NULL DEFAULT false,
    "rating" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "reviewsCount" INTEGER NOT NULL DEFAULT 0,
    "photoUrl" TEXT,
    "lastVerified" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "verifiedBy" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Station_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Service" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "icon" TEXT NOT NULL DEFAULT 'circle',

    CONSTRAINT "Service_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StationService" (
    "stationId" TEXT NOT NULL,
    "serviceId" TEXT NOT NULL,

    CONSTRAINT "StationService_pkey" PRIMARY KEY ("stationId","serviceId")
);

-- CreateTable
CREATE TABLE "StationHistory" (
    "id" TEXT NOT NULL,
    "stationId" TEXT NOT NULL,
    "field" TEXT NOT NULL,
    "oldValue" TEXT NOT NULL,
    "newValue" TEXT NOT NULL,
    "author" TEXT NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'Enseigne',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StationHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Review" (
    "id" TEXT NOT NULL,
    "stationId" TEXT NOT NULL,
    "author" TEXT NOT NULL,
    "rating" INTEGER NOT NULL,
    "comment" TEXT NOT NULL,
    "criteria" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "replyText" TEXT,
    "repliedAt" TIMESTAMP(3),
    "repliedBy" TEXT,

    CONSTRAINT "Review_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Alert" (
    "id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "severity" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "brand" TEXT NOT NULL,
    "gouvernorat" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "impact" TEXT NOT NULL,
    "stationCode" TEXT,
    "read" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "Alert_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Movement" (
    "id" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "type" TEXT NOT NULL,
    "brand" TEXT NOT NULL,
    "station" TEXT NOT NULL,
    "gouvernorat" TEXT NOT NULL,
    "impact" TEXT NOT NULL,

    CONSTRAINT "Movement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GovernoratStat" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "population" INTEGER NOT NULL,
    "vehicles" INTEGER NOT NULL,
    "motorizationRate" DOUBLE PRECISION NOT NULL,
    "avgFleetAge" DOUBLE PRECISION NOT NULL,
    "delegationCount" INTEGER NOT NULL,
    "isoCode" TEXT,
    "menPct" DOUBLE PRECISION,
    "womenPct" DOUBLE PRECISION,
    "areaKm2" DOUBLE PRECISION,
    "urbanPct" DOUBLE PRECISION,
    "ruralPct" DOUBLE PRECISION,
    "estimated" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMP(3),
    "updatedBy" TEXT,

    CONSTRAINT "GovernoratStat_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DemographicAccess" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "level" TEXT NOT NULL DEFAULT 'GOUVERNORATS',
    "canEdit" BOOLEAN NOT NULL DEFAULT false,
    "updatedBy" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DemographicAccess_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DemographicDelegation" (
    "id" TEXT NOT NULL,
    "gouvernorat" TEXT NOT NULL,
    "isoCode" TEXT NOT NULL,
    "delegation" TEXT NOT NULL,
    "population" INTEGER,
    "urbanPct" DOUBLE PRECISION,
    "ruralPct" DOUBLE PRECISION,
    "vehiclesLight" INTEGER,
    "vehiclesUtility" INTEGER,
    "vehiclesHeavy" INTEGER,
    "vehiclesBuses" INTEGER,
    "vehiclesMotorcycles" INTEGER,
    "updatedAt" TIMESTAMP(3),
    "updatedBy" TEXT,

    CONSTRAINT "DemographicDelegation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DemographicCite" (
    "id" TEXT NOT NULL,
    "gouvernorat" TEXT NOT NULL,
    "delegation" TEXT NOT NULL,
    "cite" TEXT NOT NULL,
    "population" INTEGER,
    "urbanPct" DOUBLE PRECISION,
    "vehiclesLight" INTEGER,
    "vehiclesUtility" INTEGER,
    "vehiclesHeavy" INTEGER,
    "vehiclesBuses" INTEGER,
    "vehiclesMotorcycles" INTEGER,
    "source" TEXT NOT NULL DEFAULT 'INS 2024',
    "updatedAt" TIMESTAMP(3),
    "updatedBy" TEXT,

    CONSTRAINT "DemographicCite_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RoadAxis" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "tmj" INTEGER NOT NULL,
    "heavyVehiclePct" DOUBLE PRECISION NOT NULL,
    "segments" JSONB NOT NULL,

    CONSTRAINT "RoadAxis_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InfraProject" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "budget" TEXT NOT NULL,
    "targetDate" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "lat" DOUBLE PRECISION NOT NULL,
    "lng" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "InfraProject_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Report" (
    "tenantId" TEXT,
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "period" TEXT NOT NULL,
    "scope" TEXT NOT NULL,
    "format" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'GENERATED',
    "generatedBy" TEXT NOT NULL,
    "sizeKb" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Report_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReportSchedule" (
    "tenantId" TEXT,
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "target" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReportSchedule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WatchlistAlert" (
    "tenantId" TEXT,
    "id" TEXT NOT NULL,
    "brandSlug" TEXT NOT NULL,
    "scope" TEXT NOT NULL,
    "stationLabel" TEXT NOT NULL,
    "thresholdPoints" DOUBLE PRECISION NOT NULL DEFAULT 0.8,
    "frequency" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "triggerCount" INTEGER NOT NULL DEFAULT 0,
    "lastTriggeredAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WatchlistAlert_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AlertRun" (
    "id" TEXT NOT NULL,
    "ranAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "mode" TEXT NOT NULL DEFAULT 'MANUAL',
    "brandsCovered" INTEGER NOT NULL DEFAULT 0,
    "evaluatedAlerts" INTEGER NOT NULL DEFAULT 0,
    "triggeredAlerts" INTEGER NOT NULL DEFAULT 0,
    "skippedAlerts" INTEGER NOT NULL DEFAULT 0,
    "stationsFlagged" INTEGER NOT NULL DEFAULT 0,
    "emailsQueued" INTEGER NOT NULL DEFAULT 0,
    "durationMs" INTEGER NOT NULL DEFAULT 0,
    "details" JSONB,

    CONSTRAINT "AlertRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notification" (
    "tenantId" TEXT,
    "id" TEXT NOT NULL,
    "brandSlug" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'WATCHLIST',
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "stationLabel" TEXT,
    "deltaPoints" DOUBLE PRECISION,
    "alertRunId" TEXT,
    "read" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FuelPrice" (
    "id" TEXT NOT NULL,
    "fuelType" TEXT NOT NULL,
    "priceMillimes" INTEGER NOT NULL,
    "marginMillimes" INTEGER NOT NULL,
    "effectiveAt" TIMESTAMP(3) NOT NULL,
    "decreeNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FuelPrice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SavedCalculation" (
    "tenantId" TEXT,
    "id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "params" JSONB NOT NULL,
    "result" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SavedCalculation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Contribution" (
    "id" TEXT NOT NULL,
    "stationCode" TEXT,
    "type" TEXT NOT NULL,
    "comment" TEXT NOT NULL,
    "photoUrl" TEXT,
    "author" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "validationCount" INTEGER NOT NULL DEFAULT 0,
    "lat" DOUBLE PRECISION,
    "lng" DOUBLE PRECISION,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3),

    CONSTRAINT "Contribution_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "User" (
    "tenantId" TEXT,
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'VIEWER',
    "brandSlug" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "passwordHash" TEXT,
    "totpSecret" TEXT,
    "totpEnabled" BOOLEAN NOT NULL DEFAULT false,
    "lastLoginAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TenantAccessProfile" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "permissions" JSONB NOT NULL,
    "stationScope" JSONB NOT NULL,
    "isProtected" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TenantAccessProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TenantMemberAccess" (
    "userId" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "profileId" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "isOwner" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TenantMemberAccess_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "TenantAccessConfig" (
    "tenantId" TEXT NOT NULL,
    "disabledModules" JSONB NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TenantAccessConfig_pkey" PRIMARY KEY ("tenantId")
);

-- CreateTable
CREATE TABLE "SaasContract" (
    "id" TEXT NOT NULL,
    "brandSlug" TEXT NOT NULL,
    "brandName" TEXT NOT NULL,
    "color" TEXT NOT NULL DEFAULT '#059669',
    "plan" TEXT NOT NULL DEFAULT 'PRO',
    "status" TEXT NOT NULL DEFAULT 'ACTIF',
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "renewsAt" TIMESTAMP(3) NOT NULL,
    "monthlyFee" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "seats" INTEGER NOT NULL DEFAULT 5,
    "stationQuota" INTEGER NOT NULL DEFAULT 50,
    "contactName" TEXT NOT NULL,
    "contactEmail" TEXT NOT NULL,
    "contactPhone" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SaasContract_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SaasPlan" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "monthlyFee" INTEGER NOT NULL,
    "seatsIncluded" INTEGER NOT NULL,
    "stationQuota" INTEGER NOT NULL,
    "features" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "SaasPlan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SaasInvoice" (
    "id" TEXT NOT NULL,
    "contractId" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "issuedAt" TIMESTAMP(3) NOT NULL,
    "dueAt" TIMESTAMP(3) NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'IMPAYEE',
    "paidAt" TIMESTAMP(3),
    "reminderCount" INTEGER NOT NULL DEFAULT 0,
    "lastReminderAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SaasInvoice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditEvent" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "actor" TEXT NOT NULL DEFAULT 'system',
    "brandSlug" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AiTask" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "instruction" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ENREGISTREE',
    "result" TEXT,
    "error" TEXT,
    "launchedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),
    "durationMs" INTEGER,
    "createdBy" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AiTask_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AiAgentBrandSetting" (
    "id" TEXT NOT NULL,
    "brandSlug" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AiAgentBrandSetting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AiAgentUserSetting" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AiAgentUserSetting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CartoBoundary" (
    "id" TEXT NOT NULL DEFAULT 'zone-principale',
    "name" TEXT NOT NULL DEFAULT 'Zone de couverture — Tunisie',
    "minLat" DOUBLE PRECISION NOT NULL DEFAULT 30.2,
    "maxLat" DOUBLE PRECISION NOT NULL DEFAULT 37.4,
    "minLng" DOUBLE PRECISION NOT NULL DEFAULT 7.5,
    "maxLng" DOUBLE PRECISION NOT NULL DEFAULT 11.6,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CartoBoundary_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FieldAgent" (
    "tenantId" TEXT,
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL DEFAULT '',
    "brandSlug" TEXT NOT NULL,
    "zone" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FieldAgent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Mission" (
    "tenantId" TEXT,
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "brandSlug" TEXT NOT NULL,
    "agentId" TEXT,
    "zone" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PLANIFIEE',
    "dueDate" TIMESTAMP(3),
    "instructions" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Mission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MissionTask" (
    "tenantId" TEXT,
    "id" TEXT NOT NULL,
    "missionId" TEXT NOT NULL,
    "stationCode" TEXT,
    "stationName" TEXT NOT NULL,
    "competitorSlug" TEXT,
    "targetLabel" TEXT NOT NULL,
    "lat" DOUBLE PRECISION,
    "lng" DOUBLE PRECISION,
    "taskType" TEXT NOT NULL DEFAULT 'CONTROLE_STATION',
    "status" TEXT NOT NULL DEFAULT 'TODO',
    "order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "MissionTask_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShadowPoint" (
    "tenantId" TEXT,
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "typologyCode" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'BRUT',
    "gouvernorat" TEXT NOT NULL,
    "delegation" TEXT NOT NULL,
    "cite" TEXT,
    "lat" DOUBLE PRECISION NOT NULL,
    "lng" DOUBLE PRECISION NOT NULL,
    "volumeLJ" INTEGER NOT NULL DEFAULT 0,
    "priceMillimes" INTEGER,
    "photoUrl" TEXT,
    "notes" TEXT NOT NULL DEFAULT '',
    "source" TEXT NOT NULL DEFAULT 'AGENT',
    "reporter" TEXT NOT NULL DEFAULT '',
    "brandThreat" TEXT,
    "firstSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastCheckAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ShadowPoint_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShadowPointUpdate" (
    "tenantId" TEXT,
    "id" TEXT NOT NULL,
    "pointId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "oldValue" TEXT,
    "newValue" TEXT,
    "author" TEXT NOT NULL DEFAULT '',
    "date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ShadowPointUpdate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShadowTypology" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "icon" TEXT NOT NULL DEFAULT 'circle',
    "color" TEXT NOT NULL DEFAULT '#E53935',
    "volumeLJ" INTEGER NOT NULL DEFAULT 200,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ShadowTypology_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShadowAuditor" (
    "tenantId" TEXT,
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "zone" TEXT NOT NULL,
    "brandSlug" TEXT NOT NULL DEFAULT '',
    "phone" TEXT NOT NULL DEFAULT '',
    "pointsDone" INTEGER NOT NULL DEFAULT 0,
    "rechecks" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ShadowAuditor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShadowCensusEvent" (
    "tenantId" TEXT,
    "id" TEXT NOT NULL,
    "teamLabel" TEXT NOT NULL,
    "zone" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'RECENSEMENT',
    "date" TIMESTAMP(3) NOT NULL,
    "pointsTargeted" INTEGER NOT NULL DEFAULT 0,
    "pointsFound" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'PLANIFIE',

    CONSTRAINT "ShadowCensusEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShadowConfig" (
    "id" TEXT NOT NULL DEFAULT 'shadow-config',
    "radiiM" TEXT NOT NULL DEFAULT '500,1000,2000',
    "cannibRadiusM" INTEGER NOT NULL DEFAULT 2000,
    "redZoneThreshold" INTEGER NOT NULL DEFAULT 5,
    "lossRedTnd" INTEGER NOT NULL DEFAULT 20000,
    "lossOrangeTnd" INTEGER NOT NULL DEFAULT 5000,
    "notifyRadiusM" INTEGER NOT NULL DEFAULT 500,
    "notifyActive" BOOLEAN NOT NULL DEFAULT true,
    "marginTndPerL" DOUBLE PRECISION NOT NULL DEFAULT 0.2,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ShadowConfig_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShadowMonthlyStat" (
    "tenantId" TEXT,
    "id" TEXT NOT NULL,
    "month" TEXT NOT NULL,
    "activePoints" INTEGER NOT NULL DEFAULT 0,
    "newPoints" INTEGER NOT NULL DEFAULT 0,
    "closedPoints" INTEGER NOT NULL DEFAULT 0,
    "estLossTnd" INTEGER NOT NULL DEFAULT 0,
    "note" TEXT,

    CONSTRAINT "ShadowMonthlyStat_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShadowAlert" (
    "tenantId" TEXT,
    "id" TEXT NOT NULL,
    "severity" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "detail" TEXT NOT NULL,
    "zone" TEXT NOT NULL,
    "stationCode" TEXT,
    "stationName" TEXT,
    "lossTnd" INTEGER NOT NULL DEFAULT 0,
    "date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "read" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "ShadowAlert_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VisitReport" (
    "tenantId" TEXT,
    "id" TEXT NOT NULL,
    "taskId" TEXT NOT NULL,
    "agentId" TEXT NOT NULL,
    "stationCode" TEXT,
    "gazolePrice" INTEGER,
    "essencePrice" INTEGER,
    "gplPrice" INTEGER,
    "queueMinutes" INTEGER,
    "staffCount" INTEGER,
    "cleanliness" INTEGER,
    "complianceScore" INTEGER,
    "anomalies" TEXT NOT NULL DEFAULT '',
    "competitorPractices" TEXT,
    "notes" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VisitReport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OpportunityConfig" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "weightParc" DOUBLE PRECISION NOT NULL DEFAULT 30,
    "weightPurchasing" DOUBLE PRECISION NOT NULL DEFAULT 20,
    "weightTrafic" DOUBLE PRECISION NOT NULL DEFAULT 25,
    "weightConcurrence" DOUBLE PRECISION NOT NULL DEFAULT 15,
    "weightFoncier" DOUBLE PRECISION NOT NULL DEFAULT 10,
    "zoneBlancheThreshold" DOUBLE PRECISION NOT NULL DEFAULT 35,
    "alertThreshold" DOUBLE PRECISION NOT NULL DEFAULT 70,
    "updatedBy" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OpportunityConfig_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PurchasingPower" (
    "id" TEXT NOT NULL,
    "gouvernorat" TEXT NOT NULL,
    "gdpPerCapita" DOUBLE PRECISION,
    "avgIncome" DOUBLE PRECISION,
    "index" DOUBLE PRECISION NOT NULL,
    "estimated" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" TIMESTAMP(3),
    "updatedBy" TEXT,

    CONSTRAINT "PurchasingPower_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LandIndicator" (
    "id" TEXT NOT NULL,
    "gouvernorat" TEXT NOT NULL,
    "pricePerM2" DOUBLE PRECISION,
    "availability" DOUBLE PRECISION NOT NULL,
    "urbanPressure" DOUBLE PRECISION NOT NULL,
    "estimated" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" TIMESTAMP(3),
    "updatedBy" TEXT,

    CONSTRAINT "LandIndicator_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ZoneAlert" (
    "tenantId" TEXT,
    "id" TEXT NOT NULL,
    "gouvernorat" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "score" DOUBLE PRECISION NOT NULL,
    "threshold" DOUBLE PRECISION NOT NULL,
    "message" TEXT NOT NULL,
    "acknowledged" BOOLEAN NOT NULL DEFAULT false,
    "acknowledgedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ZoneAlert_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FranchiseCandidate" (
    "tenantId" TEXT,
    "id" TEXT NOT NULL,
    "brandSlug" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "gouvernorat" TEXT NOT NULL,
    "delegation" TEXT,
    "city" TEXT,
    "experience" TEXT NOT NULL,
    "investmentRange" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'NEW',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FranchiseCandidate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FranchiseKitItem" (
    "id" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "order" INTEGER NOT NULL DEFAULT 0,
    "mandatory" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "FranchiseKitItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FranchiseContract" (
    "tenantId" TEXT,
    "id" TEXT NOT NULL,
    "candidateId" TEXT NOT NULL,
    "brandSlug" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "royaltyPct" DOUBLE PRECISION NOT NULL DEFAULT 3,
    "entryFee" DOUBLE PRECISION NOT NULL,
    "durationYears" INTEGER NOT NULL DEFAULT 5,
    "signedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FranchiseContract_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MobilityHub" (
    "tenantId" TEXT,
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "gouvernorat" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "lat" DOUBLE PRECISION NOT NULL,
    "lng" DOUBLE PRECISION NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "type" TEXT NOT NULL,
    "openedAt" TIMESTAMP(3),
    "surfaceM2" INTEGER,
    "dailyVehicles" INTEGER NOT NULL DEFAULT 0,
    "monthlyRevenue" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "manager" TEXT,
    "phone" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MobilityHub_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HubService" (
    "tenantId" TEXT,
    "id" TEXT NOT NULL,
    "hubId" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "price" DOUBLE PRECISION,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "capacityPerDay" INTEGER,
    "bookingsThisMonth" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HubService_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HubIntervention" (
    "tenantId" TEXT,
    "id" TEXT NOT NULL,
    "hubId" TEXT NOT NULL,
    "vehicleId" TEXT,
    "serviceId" TEXT,
    "type" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DONE',
    "price" DOUBLE PRECISION NOT NULL,
    "durationMin" INTEGER,
    "scheduledAt" TIMESTAMP(3) NOT NULL,
    "completedAt" TIMESTAMP(3),
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HubIntervention_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HubVehicle" (
    "tenantId" TEXT,
    "id" TEXT NOT NULL,
    "hubId" TEXT NOT NULL,
    "plate" TEXT NOT NULL,
    "brand" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "clientName" TEXT NOT NULL,
    "clientPhone" TEXT NOT NULL,
    "segment" TEXT NOT NULL,
    "lastVisit" TIMESTAMP(3),
    "visitsCount" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HubVehicle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HubConversion" (
    "tenantId" TEXT,
    "id" TEXT NOT NULL,
    "hubId" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "vehicleId" TEXT,
    "stage" TEXT NOT NULL,
    "value" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HubConversion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HubSetting" (
    "tenantId" TEXT,
    "id" TEXT NOT NULL,
    "hubId" TEXT NOT NULL,
    "horaires" JSONB NOT NULL,
    "tarifs" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedBy" TEXT,

    CONSTRAINT "HubSetting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MediaOwner" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'REGIE',
    "contact" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "brandSlug" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MediaOwner_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MediaPanel" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "mediaType" TEXT NOT NULL DEFAULT 'URBAIN',
    "supportType" TEXT NOT NULL,
    "format" TEXT NOT NULL,
    "technology" TEXT NOT NULL,
    "widthCm" INTEGER NOT NULL,
    "heightCm" INTEGER NOT NULL,
    "heightAboveGroundM" DOUBLE PRECISION NOT NULL,
    "illumination" TEXT NOT NULL DEFAULT 'AUCUNE',
    "lat" DOUBLE PRECISION NOT NULL,
    "lng" DOUBLE PRECISION NOT NULL,
    "governorat" TEXT NOT NULL,
    "delegation" TEXT NOT NULL,
    "ville" TEXT NOT NULL,
    "rue" TEXT,
    "photos" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIF',
    "authorizationRef" TEXT,
    "authorizationStart" TIMESTAMP(3),
    "authorizationEnd" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MediaPanel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MediaFace" (
    "id" TEXT NOT NULL,
    "panelId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "orientation" TEXT NOT NULL,
    "sensLecture" TEXT NOT NULL,
    "visibiliteMinM" INTEGER NOT NULL,
    "visibiliteMaxM" INTEGER NOT NULL,
    "angleMortDeg" DOUBLE PRECISION,
    "obstacles" TEXT,
    "tempsLectureS" DOUBLE PRECISION NOT NULL,
    "tmja" INTEGER NOT NULL,
    "traficHeurePointe" INTEGER NOT NULL,
    "repartitionSens" TEXT NOT NULL DEFAULT '50/50',
    "partDeuxRoues" DOUBLE PRECISION NOT NULL,
    "partVL" DOUBLE PRECISION NOT NULL,
    "partPL" DOUBLE PRECISION NOT NULL,
    "partTaxis" DOUBLE PRECISION NOT NULL,
    "vitesseReglementaire" INTEGER NOT NULL,
    "vitesseReelle" DOUBLE PRECISION NOT NULL,
    "indiceCongestion" DOUBLE PRECISION NOT NULL,
    "audienceJournaliere" INTEGER NOT NULL,
    "audienceMensuelle" INTEGER NOT NULL,
    "odvJournalieres" INTEGER NOT NULL,
    "odvMensuelles" INTEGER NOT NULL,
    "profilDemographique" TEXT NOT NULL,
    "cspDominante" TEXT NOT NULL,
    "partResidents" DOUBLE PRECISION NOT NULL,
    "partPassants" DOUBLE PRECISION NOT NULL,
    "stationsProprietaireRayon" INTEGER NOT NULL,
    "stationsConcurrentesRayon" INTEGER NOT NULL,
    "panneauxRayon1km" INTEGER NOT NULL,
    "partDeVoix" DOUBLE PRECISION NOT NULL,
    "pois" JSONB NOT NULL,
    "prixSemaine" DOUBLE PRECISION NOT NULL,
    "prixMois" DOUBLE PRECISION NOT NULL,
    "prixTrimestre" DOUBLE PRECISION NOT NULL,
    "prixSemestre" DOUBLE PRECISION NOT NULL,
    "prixAnnee" DOUBLE PRECISION NOT NULL,
    "remiseVolumeMax" DOUBLE PRECISION NOT NULL,
    "tauxOccupation12m" DOUBLE PRECISION NOT NULL,
    "dateDerniereCampagne" TIMESTAMP(3),
    "clientsActuels" JSONB NOT NULL,
    "contraintesMunicipales" TEXT,
    "zonesInterdites" JSONB NOT NULL,
    "alcoolAutorise" BOOLEAN NOT NULL DEFAULT false,
    "procedureReservation" TEXT,
    "visibilityMode" TEXT NOT NULL DEFAULT 'PUBLIQUE',
    "exclusiveBrandSlug" TEXT,
    "allowedBrandSlugs" JSONB NOT NULL,
    "excludedBrandSlugs" JSONB NOT NULL DEFAULT '[]',
    "allowedGroups" JSONB NOT NULL,
    "allowedZones" JSONB NOT NULL,
    "visibilityConditions" JSONB,
    "status" TEXT NOT NULL DEFAULT 'DISPONIBLE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MediaFace_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MediaBrandGroup" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "brandSlugs" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MediaBrandGroup_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MediaMemberSetting" (
    "tenantId" TEXT,
    "userId" TEXT NOT NULL,
    "perimeterType" TEXT NOT NULL DEFAULT 'TOUT',
    "perimeterValue" JSONB NOT NULL,
    "scoreWeights" JSONB NOT NULL,
    "favoriteColumns" JSONB NOT NULL,
    "branding" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MediaMemberSetting_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "MediaSimulation" (
    "tenantId" TEXT,
    "id" TEXT NOT NULL,
    "brandSlug" TEXT NOT NULL,
    "authorEmail" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "client" TEXT,
    "dateStart" TIMESTAMP(3),
    "dateEnd" TIMESTAMP(3),
    "currentStep" INTEGER NOT NULL DEFAULT 1,
    "status" TEXT NOT NULL DEFAULT 'BROUILLON',
    "selections" JSONB NOT NULL,
    "params" JSONB NOT NULL,
    "results" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MediaSimulation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MediaShareLink" (
    "tenantId" TEXT,
    "id" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "simulationId" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revoked" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MediaShareLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MediaAuditEntry" (
    "id" TEXT NOT NULL,
    "actorEmail" TEXT NOT NULL,
    "actorName" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT,
    "entityLabel" TEXT,
    "field" TEXT,
    "oldValue" TEXT,
    "newValue" TEXT,
    "ip" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MediaAuditEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MediaSavedFilter" (
    "tenantId" TEXT,
    "id" TEXT NOT NULL,
    "userEmail" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "filters" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MediaSavedFilter_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MediaEngineSetting" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MediaEngineSetting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TenantCatalogValue" (
    "tenantId" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'OVERRIDE',
    "values" JSONB NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TenantCatalogValue_pkey" PRIMARY KEY ("tenantId","entityType","entityId")
);

-- CreateTable
CREATE TABLE "TenantDataAudit" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "actorName" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "before" JSONB NOT NULL,
    "after" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TenantDataAudit_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Brand_slug_key" ON "Brand"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "Station_code_key" ON "Station"("code");

-- CreateIndex
CREATE UNIQUE INDEX "Service_slug_key" ON "Service"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "GovernoratStat_name_key" ON "GovernoratStat"("name");

-- CreateIndex
CREATE UNIQUE INDEX "DemographicAccess_userId_key" ON "DemographicAccess"("userId");

-- CreateIndex
CREATE INDEX "DemographicDelegation_gouvernorat_idx" ON "DemographicDelegation"("gouvernorat");

-- CreateIndex
CREATE UNIQUE INDEX "DemographicDelegation_gouvernorat_delegation_key" ON "DemographicDelegation"("gouvernorat", "delegation");

-- CreateIndex
CREATE INDEX "DemographicCite_gouvernorat_delegation_idx" ON "DemographicCite"("gouvernorat", "delegation");

-- CreateIndex
CREATE UNIQUE INDEX "DemographicCite_gouvernorat_delegation_cite_key" ON "DemographicCite"("gouvernorat", "delegation", "cite");

-- CreateIndex
CREATE INDEX "Report_tenantId_idx" ON "Report"("tenantId");

-- CreateIndex
CREATE INDEX "ReportSchedule_tenantId_idx" ON "ReportSchedule"("tenantId");

-- CreateIndex
CREATE INDEX "WatchlistAlert_tenantId_idx" ON "WatchlistAlert"("tenantId");

-- CreateIndex
CREATE INDEX "Notification_tenantId_idx" ON "Notification"("tenantId");

-- CreateIndex
CREATE INDEX "FuelPrice_fuelType_effectiveAt_idx" ON "FuelPrice"("fuelType", "effectiveAt");

-- CreateIndex
CREATE INDEX "SavedCalculation_tenantId_idx" ON "SavedCalculation"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE INDEX "User_tenantId_idx" ON "User"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "TenantAccessProfile_tenantId_id_key" ON "TenantAccessProfile"("tenantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "TenantAccessProfile_tenantId_name_key" ON "TenantAccessProfile"("tenantId", "name");

-- CreateIndex
CREATE INDEX "TenantMemberAccess_tenantId_idx" ON "TenantMemberAccess"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "SaasContract_brandSlug_key" ON "SaasContract"("brandSlug");

-- CreateIndex
CREATE UNIQUE INDEX "SaasPlan_code_key" ON "SaasPlan"("code");

-- CreateIndex
CREATE UNIQUE INDEX "SaasInvoice_number_key" ON "SaasInvoice"("number");

-- CreateIndex
CREATE UNIQUE INDEX "AiAgentBrandSetting_brandSlug_key" ON "AiAgentBrandSetting"("brandSlug");

-- CreateIndex
CREATE UNIQUE INDEX "AiAgentUserSetting_userId_key" ON "AiAgentUserSetting"("userId");

-- CreateIndex
CREATE INDEX "FieldAgent_tenantId_idx" ON "FieldAgent"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "FieldAgent_tenantId_code_key" ON "FieldAgent"("tenantId", "code");

-- CreateIndex
CREATE INDEX "Mission_tenantId_idx" ON "Mission"("tenantId");

-- CreateIndex
CREATE INDEX "MissionTask_tenantId_idx" ON "MissionTask"("tenantId");

-- CreateIndex
CREATE INDEX "ShadowPoint_tenantId_idx" ON "ShadowPoint"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "ShadowPoint_tenantId_code_key" ON "ShadowPoint"("tenantId", "code");

-- CreateIndex
CREATE INDEX "ShadowPointUpdate_tenantId_idx" ON "ShadowPointUpdate"("tenantId");

-- CreateIndex
CREATE INDEX "ShadowPointUpdate_pointId_date_idx" ON "ShadowPointUpdate"("pointId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "ShadowTypology_code_key" ON "ShadowTypology"("code");

-- CreateIndex
CREATE INDEX "ShadowAuditor_tenantId_idx" ON "ShadowAuditor"("tenantId");

-- CreateIndex
CREATE INDEX "ShadowCensusEvent_tenantId_idx" ON "ShadowCensusEvent"("tenantId");

-- CreateIndex
CREATE INDEX "ShadowMonthlyStat_tenantId_idx" ON "ShadowMonthlyStat"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "ShadowMonthlyStat_tenantId_month_key" ON "ShadowMonthlyStat"("tenantId", "month");

-- CreateIndex
CREATE INDEX "ShadowAlert_tenantId_idx" ON "ShadowAlert"("tenantId");

-- CreateIndex
CREATE INDEX "VisitReport_tenantId_idx" ON "VisitReport"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "PurchasingPower_gouvernorat_key" ON "PurchasingPower"("gouvernorat");

-- CreateIndex
CREATE UNIQUE INDEX "LandIndicator_gouvernorat_key" ON "LandIndicator"("gouvernorat");

-- CreateIndex
CREATE INDEX "ZoneAlert_tenantId_idx" ON "ZoneAlert"("tenantId");

-- CreateIndex
CREATE INDEX "ZoneAlert_gouvernorat_idx" ON "ZoneAlert"("gouvernorat");

-- CreateIndex
CREATE INDEX "FranchiseCandidate_tenantId_idx" ON "FranchiseCandidate"("tenantId");

-- CreateIndex
CREATE INDEX "FranchiseCandidate_brandSlug_status_idx" ON "FranchiseCandidate"("brandSlug", "status");

-- CreateIndex
CREATE INDEX "FranchiseContract_tenantId_idx" ON "FranchiseContract"("tenantId");

-- CreateIndex
CREATE INDEX "FranchiseContract_brandSlug_status_idx" ON "FranchiseContract"("brandSlug", "status");

-- CreateIndex
CREATE UNIQUE INDEX "FranchiseContract_tenantId_reference_key" ON "FranchiseContract"("tenantId", "reference");

-- CreateIndex
CREATE INDEX "MobilityHub_tenantId_idx" ON "MobilityHub"("tenantId");

-- CreateIndex
CREATE INDEX "MobilityHub_gouvernorat_idx" ON "MobilityHub"("gouvernorat");

-- CreateIndex
CREATE UNIQUE INDEX "MobilityHub_tenantId_code_key" ON "MobilityHub"("tenantId", "code");

-- CreateIndex
CREATE INDEX "HubService_tenantId_idx" ON "HubService"("tenantId");

-- CreateIndex
CREATE INDEX "HubService_hubId_idx" ON "HubService"("hubId");

-- CreateIndex
CREATE INDEX "HubIntervention_tenantId_idx" ON "HubIntervention"("tenantId");

-- CreateIndex
CREATE INDEX "HubIntervention_hubId_scheduledAt_idx" ON "HubIntervention"("hubId", "scheduledAt");

-- CreateIndex
CREATE INDEX "HubVehicle_tenantId_idx" ON "HubVehicle"("tenantId");

-- CreateIndex
CREATE INDEX "HubVehicle_hubId_idx" ON "HubVehicle"("hubId");

-- CreateIndex
CREATE UNIQUE INDEX "HubVehicle_tenantId_plate_key" ON "HubVehicle"("tenantId", "plate");

-- CreateIndex
CREATE INDEX "HubConversion_tenantId_idx" ON "HubConversion"("tenantId");

-- CreateIndex
CREATE INDEX "HubConversion_hubId_stage_idx" ON "HubConversion"("hubId", "stage");

-- CreateIndex
CREATE UNIQUE INDEX "HubSetting_hubId_key" ON "HubSetting"("hubId");

-- CreateIndex
CREATE INDEX "HubSetting_tenantId_idx" ON "HubSetting"("tenantId");

-- CreateIndex
CREATE INDEX "HubSetting_hubId_idx" ON "HubSetting"("hubId");

-- CreateIndex
CREATE UNIQUE INDEX "MediaOwner_code_key" ON "MediaOwner"("code");

-- CreateIndex
CREATE UNIQUE INDEX "MediaPanel_code_key" ON "MediaPanel"("code");

-- CreateIndex
CREATE INDEX "MediaPanel_mediaType_idx" ON "MediaPanel"("mediaType");

-- CreateIndex
CREATE INDEX "MediaPanel_governorat_idx" ON "MediaPanel"("governorat");

-- CreateIndex
CREATE UNIQUE INDEX "MediaFace_code_key" ON "MediaFace"("code");

-- CreateIndex
CREATE INDEX "MediaFace_panelId_idx" ON "MediaFace"("panelId");

-- CreateIndex
CREATE INDEX "MediaFace_status_idx" ON "MediaFace"("status");

-- CreateIndex
CREATE UNIQUE INDEX "MediaBrandGroup_name_key" ON "MediaBrandGroup"("name");

-- CreateIndex
CREATE INDEX "MediaMemberSetting_tenantId_idx" ON "MediaMemberSetting"("tenantId");

-- CreateIndex
CREATE INDEX "MediaSimulation_tenantId_idx" ON "MediaSimulation"("tenantId");

-- CreateIndex
CREATE INDEX "MediaSimulation_brandSlug_idx" ON "MediaSimulation"("brandSlug");

-- CreateIndex
CREATE UNIQUE INDEX "MediaShareLink_token_key" ON "MediaShareLink"("token");

-- CreateIndex
CREATE INDEX "MediaShareLink_tenantId_idx" ON "MediaShareLink"("tenantId");

-- CreateIndex
CREATE INDEX "MediaAuditEntry_entityType_entityId_idx" ON "MediaAuditEntry"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "MediaAuditEntry_createdAt_idx" ON "MediaAuditEntry"("createdAt");

-- CreateIndex
CREATE INDEX "MediaSavedFilter_tenantId_idx" ON "MediaSavedFilter"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "MediaEngineSetting_key_key" ON "MediaEngineSetting"("key");

-- CreateIndex
CREATE INDEX "TenantDataAudit_tenantId_entityType_entityId_createdAt_idx" ON "TenantDataAudit"("tenantId", "entityType", "entityId", "createdAt");

-- AddForeignKey
ALTER TABLE "Station" ADD CONSTRAINT "Station_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StationService" ADD CONSTRAINT "StationService_stationId_fkey" FOREIGN KEY ("stationId") REFERENCES "Station"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StationService" ADD CONSTRAINT "StationService_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "Service"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StationHistory" ADD CONSTRAINT "StationHistory_stationId_fkey" FOREIGN KEY ("stationId") REFERENCES "Station"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Review" ADD CONSTRAINT "Review_stationId_fkey" FOREIGN KEY ("stationId") REFERENCES "Station"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Report" ADD CONSTRAINT "Report_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Brand"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReportSchedule" ADD CONSTRAINT "ReportSchedule_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Brand"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WatchlistAlert" ADD CONSTRAINT "WatchlistAlert_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Brand"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Brand"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SavedCalculation" ADD CONSTRAINT "SavedCalculation_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Brand"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Brand"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TenantAccessProfile" ADD CONSTRAINT "TenantAccessProfile_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Brand"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TenantMemberAccess" ADD CONSTRAINT "TenantMemberAccess_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TenantMemberAccess" ADD CONSTRAINT "TenantMemberAccess_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Brand"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TenantMemberAccess" ADD CONSTRAINT "TenantMemberAccess_tenantId_profileId_fkey" FOREIGN KEY ("tenantId", "profileId") REFERENCES "TenantAccessProfile"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TenantAccessConfig" ADD CONSTRAINT "TenantAccessConfig_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Brand"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SaasInvoice" ADD CONSTRAINT "SaasInvoice_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "SaasContract"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FieldAgent" ADD CONSTRAINT "FieldAgent_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Brand"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Mission" ADD CONSTRAINT "Mission_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Brand"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Mission" ADD CONSTRAINT "Mission_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "FieldAgent"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MissionTask" ADD CONSTRAINT "MissionTask_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Brand"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MissionTask" ADD CONSTRAINT "MissionTask_missionId_fkey" FOREIGN KEY ("missionId") REFERENCES "Mission"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShadowPoint" ADD CONSTRAINT "ShadowPoint_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Brand"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShadowPointUpdate" ADD CONSTRAINT "ShadowPointUpdate_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Brand"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShadowPointUpdate" ADD CONSTRAINT "ShadowPointUpdate_pointId_fkey" FOREIGN KEY ("pointId") REFERENCES "ShadowPoint"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShadowAuditor" ADD CONSTRAINT "ShadowAuditor_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Brand"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShadowCensusEvent" ADD CONSTRAINT "ShadowCensusEvent_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Brand"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShadowMonthlyStat" ADD CONSTRAINT "ShadowMonthlyStat_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Brand"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShadowAlert" ADD CONSTRAINT "ShadowAlert_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Brand"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VisitReport" ADD CONSTRAINT "VisitReport_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Brand"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VisitReport" ADD CONSTRAINT "VisitReport_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "MissionTask"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VisitReport" ADD CONSTRAINT "VisitReport_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "FieldAgent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ZoneAlert" ADD CONSTRAINT "ZoneAlert_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Brand"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FranchiseCandidate" ADD CONSTRAINT "FranchiseCandidate_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Brand"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FranchiseContract" ADD CONSTRAINT "FranchiseContract_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Brand"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FranchiseContract" ADD CONSTRAINT "FranchiseContract_candidateId_fkey" FOREIGN KEY ("candidateId") REFERENCES "FranchiseCandidate"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MobilityHub" ADD CONSTRAINT "MobilityHub_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Brand"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HubService" ADD CONSTRAINT "HubService_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Brand"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HubService" ADD CONSTRAINT "HubService_hubId_fkey" FOREIGN KEY ("hubId") REFERENCES "MobilityHub"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HubIntervention" ADD CONSTRAINT "HubIntervention_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Brand"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HubIntervention" ADD CONSTRAINT "HubIntervention_hubId_fkey" FOREIGN KEY ("hubId") REFERENCES "MobilityHub"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HubIntervention" ADD CONSTRAINT "HubIntervention_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "HubVehicle"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HubIntervention" ADD CONSTRAINT "HubIntervention_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "HubService"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HubVehicle" ADD CONSTRAINT "HubVehicle_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Brand"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HubVehicle" ADD CONSTRAINT "HubVehicle_hubId_fkey" FOREIGN KEY ("hubId") REFERENCES "MobilityHub"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HubConversion" ADD CONSTRAINT "HubConversion_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Brand"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HubConversion" ADD CONSTRAINT "HubConversion_hubId_fkey" FOREIGN KEY ("hubId") REFERENCES "MobilityHub"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HubConversion" ADD CONSTRAINT "HubConversion_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "HubVehicle"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HubSetting" ADD CONSTRAINT "HubSetting_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Brand"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HubSetting" ADD CONSTRAINT "HubSetting_hubId_fkey" FOREIGN KEY ("hubId") REFERENCES "MobilityHub"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MediaPanel" ADD CONSTRAINT "MediaPanel_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "MediaOwner"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MediaFace" ADD CONSTRAINT "MediaFace_panelId_fkey" FOREIGN KEY ("panelId") REFERENCES "MediaPanel"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MediaMemberSetting" ADD CONSTRAINT "MediaMemberSetting_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Brand"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MediaSimulation" ADD CONSTRAINT "MediaSimulation_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Brand"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MediaShareLink" ADD CONSTRAINT "MediaShareLink_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Brand"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MediaShareLink" ADD CONSTRAINT "MediaShareLink_simulationId_fkey" FOREIGN KEY ("simulationId") REFERENCES "MediaSimulation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MediaSavedFilter" ADD CONSTRAINT "MediaSavedFilter_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Brand"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TenantCatalogValue" ADD CONSTRAINT "TenantCatalogValue_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Brand"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TenantDataAudit" ADD CONSTRAINT "TenantDataAudit_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Brand"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


CREATE UNIQUE INDEX "FieldAgent_unassigned_code_key" ON "FieldAgent" ("code") WHERE "tenantId" IS NULL;

CREATE UNIQUE INDEX "ShadowPoint_unassigned_code_key" ON "ShadowPoint" ("code") WHERE "tenantId" IS NULL;

CREATE UNIQUE INDEX "ShadowMonthlyStat_unassigned_month_key" ON "ShadowMonthlyStat" ("month") WHERE "tenantId" IS NULL;

CREATE UNIQUE INDEX "FranchiseContract_unassigned_reference_key" ON "FranchiseContract" ("reference") WHERE "tenantId" IS NULL;

CREATE UNIQUE INDEX "MobilityHub_unassigned_code_key" ON "MobilityHub" ("code") WHERE "tenantId" IS NULL;

CREATE UNIQUE INDEX "HubVehicle_unassigned_plate_key" ON "HubVehicle" ("plate") WHERE "tenantId" IS NULL;

CREATE FUNCTION black_baril_audit_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Tenant audit is append-only'; END; $$;
CREATE TRIGGER "TenantDataAudit_no_change" BEFORE UPDATE OR DELETE ON "TenantDataAudit" FOR EACH ROW EXECUTE FUNCTION black_baril_audit_append_only();
CREATE TRIGGER "TenantDataAudit_no_truncate" BEFORE TRUNCATE ON "TenantDataAudit" FOR EACH STATEMENT EXECUTE FUNCTION black_baril_audit_append_only();
