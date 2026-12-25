// Operational data is private to a tenant, never inherited from the shared catalogue.
export const TENANT_PRIVATE_MODELS = [
  "MissionCampaignV2", "MissionMemberV2", "MissionVisitV2", "MissionEventV2",
  "TerrainBureau", "TerrainLienInscription", "TerrainControleur", "TerrainAcces", "TerrainAffectation",
  "TerritoireNomEnseigne",
  "PointTerrain", "ShadowSiteV2", "ShadowObservationV2", "ShadowEventV2",
  "Report",
  "ReportSchedule",
  "SavedCalculation",
  "WatchlistAlert",
  "Notification",
  "FieldAgent",
  "Mission",
  "MissionTask",
  "VisitReport",
  "ShadowAuditor",
  "ShadowCensusEvent",
  "FranchiseCandidate",
  "FranchiseContract",
  "MobilityHub",
  "HubService",
  "HubIntervention",
  "HubVehicle",
  "HubConversion",
  "HubSetting",
  "MediaMemberSetting",
  "MediaSimulation",
  "MediaShareLink",
  "MediaSavedFilter"
, "ShadowPoint", "ShadowPointUpdate", "ShadowAlert", "ShadowMonthlyStat", "ZoneAlert"] as const
export const TENANT_CATALOG_TYPES = ['STATION','MEDIA_FACE'] as const
// Authoritative catalogue maintenance is separate from tenant workspaces.
export const PLATFORM_REFERENCE_MODELS = ['AdministrativeDataset','AdministrativeArea','SaasPlan','StationService','Brand','Service','StationHistory','Alert','Movement','GovernoratStat','DemographicDelegation','DemographicCite','RoadAxis','InfraProject','FuelPrice','ShadowTypology','ShadowConfig','OpportunityConfig','PurchasingPower','LandIndicator','FranchiseKitItem','MediaUrbanReference','MediaOwner','MediaPanel','MediaBrandGroup','MediaEngineSetting','CartoBoundary','TerritoireNom','TerritoireVariante'] as const
// Older configuration tables keep their original keys until their next schema migration.
export const LEGACY_TENANT_KEYS:Record<string,string>={AiAgentBrandSetting:'brandSlug',AiAgentUserSetting:'userId',DemographicAccess:'userId',SaasContract:'brandSlug',SaasInvoice:'contract',AuditEvent:'brandSlug'}
export const PLATFORM_ONLY_MODELS=['CitizenProfile','CitizenSubmission','CitizenRateBucket','AiTask','AlertRun','MediaAuditEntry','TenantAccessProfile','TenantMemberAccess','TenantAccessConfig'] as const
export const SHARED_INTAKE_MODELS=['Review','Contribution'] as const
export const TENANT_REPOSITORY_MODELS=['TenantCatalogValue','TenantDataAudit'] as const
