/**
 * Skill normalization shared by the JD parser and ATS scorer.
 * Maps common aliases to one canonical lowercase form so "ReactJS", "React.js" and "react" match.
 */
const ALIASES: Record<string, string> = {
  "reactjs": "react",
  "react.js": "react",
  "nodejs": "node.js",
  "node": "node.js",
  "nextjs": "next.js",
  "next": "next.js",
  "vuejs": "vue",
  "vue.js": "vue",
  "js": "javascript",
  "ts": "typescript",
  "golang": "go",
  "postgres": "postgresql",
  "psql": "postgresql",
  "mongo": "mongodb",
  "k8s": "kubernetes",
  "aws cloud": "aws",
  "amazon web services": "aws",
  "gcp": "google cloud",
  "google cloud platform": "google cloud",
  "ms azure": "azure",
  "microsoft azure": "azure",
  "ml": "machine learning",
  "dl": "deep learning",
  "nlp": "natural language processing",
  "ci/cd": "ci/cd",
  "cicd": "ci/cd",
  "rest api": "rest",
  "restful": "rest",
  "restful apis": "rest",
  "rest apis": "rest",
  "c sharp": "c#",
  "dotnet": ".net",
  "springboot": "spring boot",
  "tailwindcss": "tailwind",
  "tailwind css": "tailwind",
  "py": "python",
  "sklearn": "scikit-learn",
  "gen ai": "generative ai",
  "genai": "generative ai",
  "llms": "llm",
};

/** Aliases that are too ambiguous to search for in free text ("next steps", "graph node"). */
const TEXT_UNSAFE_ALIASES = new Set(["next", "node", "py", "ts", "dl", "js"]);

/** All surface forms (canonical + safe aliases) to look for in free text for a canonical skill. */
export function surfaceForms(canonical: string): string[] {
  const forms = new Set([canonical]);
  for (const [alias, target] of Object.entries(ALIASES)) {
    if (target === canonical && !TEXT_UNSAFE_ALIASES.has(alias)) forms.add(alias);
  }
  return [...forms];
}

export function normalizeSkill(raw: string): string {
  const s = raw.trim().toLowerCase().replace(/\s+/g, " ").replace(/[.,;:]+$/, "");
  return ALIASES[s] ?? s;
}

/**
 * Curated vocabulary used by the heuristic (non-AI) JD parser.
 * The AI parser is the primary path; this is a deterministic fallback and a scorer input.
 */
export const KNOWN_SKILLS: readonly string[] = [
  // languages
  "javascript", "typescript", "python", "java", "go", "rust", "c", "c++", "c#", "kotlin", "swift",
  "ruby", "php", "scala", "r", "sql", "bash", "dart", "matlab",
  // web / frameworks
  "react", "next.js", "vue", "angular", "svelte", "node.js", "express", "nestjs", "django", "flask",
  "fastapi", "spring boot", "spring", ".net", "rails", "laravel", "html", "css", "tailwind", "redux",
  "graphql", "rest", "grpc", "react native", "flutter",
  // data / ml
  "postgresql", "mysql", "mongodb", "redis", "elasticsearch", "kafka", "spark", "hadoop", "airflow",
  "snowflake", "bigquery", "dbt", "pandas", "numpy", "scikit-learn", "tensorflow", "pytorch",
  "machine learning", "deep learning", "natural language processing", "computer vision",
  "generative ai", "llm", "data analysis", "data visualization", "power bi", "tableau", "excel", "etl",
  "statistics",
  // cloud / devops
  "aws", "azure", "google cloud", "docker", "kubernetes", "terraform", "ansible", "jenkins",
  "github actions", "ci/cd", "linux", "git", "microservices", "serverless", "nginx", "prometheus",
  "grafana",
  // practices / misc
  "agile", "scrum", "jira", "unit testing", "tdd", "system design", "distributed systems",
  "object-oriented programming", "data structures", "algorithms", "security", "oauth", "figma",
  "seo", "product management", "stakeholder management", "communication", "leadership",
];
