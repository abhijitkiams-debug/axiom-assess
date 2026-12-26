import { defineRailway, github, project, service } from "railway/iac";
// This repository manages only its own resources in the environment. Other
// repositories export their own partial name.
// See https://docs.railway.com/infrastructure-as-code#multi-repo-projects
export const partial = "axiom-assess";
export default defineRailway(() => {
  const axiomAssess = service("axiom-assess", {
    source: github("abhijitkiams-debug/axiom-assess", { branch: "main" }),
    build: { buildEnvironment: "V3", builder: "DOCKERFILE", dockerfilePath: "Dockerfile" },
    healthcheck: "/login",
    healthcheckTimeout: 300,
    deploy: { restartPolicyType: "ON_FAILURE", restartPolicyMaxRetries: 10 },
    replicas: { "asia-southeast1-eqsg3a": 1 },
  });

  return project("disciplined-commitment", {
    variables: { managed: false },
    resources: [axiomAssess],
  });
});
