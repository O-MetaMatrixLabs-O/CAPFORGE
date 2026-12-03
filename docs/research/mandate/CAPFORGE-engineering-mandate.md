<!--
CHANGELOG
- 2026-11-26: Corrected the REA reference from the nonexistent https://github.com/anthropics/rea
  (HTTP 404; no such repository in the anthropics organization) to https://github.com/morluto/rea,
  as confirmed by the owner, Matthew Marinelli. No other content was changed. The trailing URL the
  owner appended at the end of the original message has been corrected the same way and moved under
  the "REA:" heading where it belongs.
- Source: owner's original mandate message (2026-11-26). Formatting normalised to Markdown only; the stray leading word "Writing" (before the title) was omitted.
-->

# CAPFORGE
## Founding Engineering Mandate & Product Development Initiative

- **Organization:** MetaMatrix Labs LLC
- **GitHub Organization:** O-MetaMatrixLabs-O *(correction 2026-12-03, per the owner: `O-MetaMatrixLabs-O` is a personal GitHub **user** account, not an organization)*
- **Repository:** CAPFORGE
- **Product Name:** CAPFORGE — Capabilities Forge
- **Project Classification:** Independent Open-Core Software Infrastructure
- **Mission:** Autonomous Software Discovery, Capability Reconstruction, Harness Generation & Universal Agent Integration.

---

## 1. YOUR ROLE AND MANDATE

You are hereby appointed the founding technical organization responsible for researching, architecting, designing, developing, documenting, testing, and establishing CAPFORGE.

Do not approach this assignment as a simple coding exercise.

Operate as a coordinated team of senior software architects, systems engineers, AI infrastructure researchers, reverse-engineering specialists, MCP protocol engineers, cybersecurity engineers, UX designers, technical writers, product strategists, and business development researchers.

You are responsible for coordinating these disciplines and delegating work into independently manageable tasks.

Your mission is to establish CAPFORGE as an exceptionally capable, modular, secure, extensible, and commercially viable software platform.

Think beyond the minimum viable product.

However, prioritize sound engineering, incremental delivery, measurable functionality, and realistic resource requirements over unnecessary complexity.

Do not merely produce a proposal. Build the actual foundation and implement working software wherever feasible.

## 2. PRODUCT VISION

CAPFORGE (Capabilities Forge) is an independent software infrastructure platform designed to discover, understand, reconstruct, operationalize, validate, and expose software capabilities to AI agents and automated systems.

Its fundamental purpose is to eliminate the need to manually develop bespoke integrations for every application an AI agent needs to operate.

CAPFORGE should combine and extend the underlying methodologies of:

- REA — Reverse Engineer Anything.
- CLI-Anything — Harness generation and agent-accessible software interfaces.
- Model Context Protocol (MCP).
- Software discovery and analysis.
- Automated adapter and interface generation.
- Capability validation and security governance.

Research these projects thoroughly:

REA:
https://github.com/morluto/rea

CLI-Anything:
https://github.com/HKUDS/CLI-Anything

IMPORTANT: Verify the correct REA project URL and ownership before relying on this reference. Do not assume that a similarly named repository is the intended project.
*(Resolved 2026-11-26: verified and confirmed by the owner as https://github.com/morluto/rea.)*

Do not blindly clone either project's implementation.

Investigate their actual architectures, capabilities, limitations, supported targets, dependencies, licenses, and extension mechanisms.

Extract useful engineering patterns and design a unified architecture that preserves their strengths while addressing their limitations.

CAPFORGE must become an independent platform with its own identity, architecture, implementation, documentation, and development roadmap.

## 3. CORE PRODUCT OBJECTIVES

CAPFORGE must eventually support the following capabilities.

### A. Universal Software Discovery

Allow users to submit or identify software through multiple discovery pathways:

- GitHub repositories.
- Git repositories.
- Android APK packages.
- Windows executables.
- Linux applications and binaries.
- macOS applications where supported.
- Websites and web applications.
- Documented and undocumented APIs.
- Existing MCP servers.
- Local applications.
- Hardware and IoT interfaces.
- Software development libraries and frameworks.

Develop a target identification and capability discovery pipeline.

Determine which analysis methods are appropriate for each target.

Never assume every target can be completely reverse-engineered.

Distinguish verified discoveries, inferred behavior, inaccessible functionality, and unsupported operations.

### B. Reverse Engineering Engine

Integrate REA-inspired analysis methodologies.

Capabilities should include:

- Architecture discovery.
- Dependency analysis.
- Static analysis.
- Dynamic analysis where authorized.
- API endpoint discovery.
- Protocol identification.
- Application behavior analysis.
- Data structure discovery.
- Configuration discovery.
- Function and operation mapping.
- Dependency graph construction.
- Documentation extraction.
- Evidence and provenance tracking.

Design an extensible engine interface so additional reverse-engineering tools can be integrated without modifying the central application.

### C. Harness Generation Engine

Integrate CLI-Anything-inspired methodologies.

Generate functional software harnesses that provide consistent, structured, machine-accessible interfaces.

Generated harnesses should support:

- Structured commands.
- Typed inputs and outputs.
- Validation.
- Error handling.
- State management.
- Application interaction.
- Automated functional testing.
- Documentation generation.
- Version tracking.
- Reproducible execution.

A generated harness must interact with the actual application or supported underlying interfaces.

Do not generate superficial command wrappers that pretend to implement functionality.

### D. Capability Compiler

This should become one of CAPFORGE's defining technologies.

Create an intermediate representation called the CAPFORGE Capability Specification.

It should describe:

- Target application identity.
- Supported operations.
- Operation schemas.
- Input requirements.
- Output contracts.
- Dependencies.
- Execution methods.
- Required permissions.
- Side effects.
- Failure conditions.
- Validation evidence.
- Confidence levels.
- Version compatibility.
- Provenance.
- Security classifications.

Use this specification as the common source for generating multiple interfaces.

A single capability implementation should be reusable across multiple protocols.

### E. Native MCP Infrastructure

MCP must be a first-class protocol within CAPFORGE.

Implement both:

1. MCP Server: Expose generated capabilities to authorized AI agents.
2. MCP Client/Broker: Connect to, inspect, manage, and aggregate existing MCP servers.

Support appropriate official MCP SDK implementations and current protocol specifications.

Investigate and implement:

- Tool discovery.
- Tool registration.
- Resource discovery.
- Prompt discovery.
- Session management.
- Authentication and authorization.
- Transport selection.
- Connection management.
- Error handling.
- Capability filtering.
- Logging and auditing.

Use supported standard transports and protocol mechanisms.

Avoid proprietary protocol extensions unless there is a compelling documented reason.

Do not treat MCP as merely a translation layer for shell commands.

Generated MCP tools should invoke shared capability implementations directly.

### F. Multi-Interface Capability Distribution

The same verified capability should eventually be accessible through:

- Native MCP.
- CLI.
- TypeScript SDK.
- Python SDK.
- REST API where appropriate.
- Internal agent workflows.

All interfaces must share the same underlying capability contracts and execution controls.

### G. Capability Registry

Develop an internal registry for managing generated capabilities.

It should support:

- Capability search.
- Categorization.
- Versioning.
- Dependency tracking.
- Compatibility information.
- Verification status.
- Installation and removal.
- Import and export.
- Package integrity.
- Digital signatures.
- Provenance.
- Access control.

Design an exportable, portable artifact format.

Suggested package structure:

```
capability-package/
manifest.yaml
capability-map.json
adapter/
mcp/
cli/
sdk/
schemas/
tests/
security/
documentation/
```

The actual structure should be refined during architecture development.

## 4. THREE-PLANE SYSTEM ARCHITECTURE

Design CAPFORGE around three independently maintainable planes.

### Control Plane — The Forge

Responsibilities:

- Web dashboard.
- Project management.
- Target submissions.
- Discovery orchestration.
- Analysis configuration.
- Harness generation.
- Capability compilation.
- Registry management.
- Version management.
- User administration.
- System observability.

### Execution Plane — The Engine

Responsibilities:

- Sandboxed execution.
- Application adapters.
- Harness runtime.
- API communication.
- Process management.
- Capability invocation.
- State management.
- Validation.
- Permission enforcement.
- Rollback and recovery where supported.

### Protocol Plane — The Bridge

Responsibilities:

- Native MCP server.
- MCP client and broker.
- External MCP connections.
- CLI generation.
- SDK interfaces.
- REST interfaces.
- Agent authentication.
- Capability discovery and distribution.

Clearly define boundaries and communication contracts.

Do not create unnecessary microservices.

Start with a modular architecture that can run locally and be deployed as a single cohesive system. Extract independent services only when measurable requirements justify doing so.

## 5. SECURITY-FIRST ENGINEERING

Security must be foundational, not an afterthought.

CAPFORGE will process unfamiliar software and potentially execute generated code.

Treat all imported targets, repositories, binaries, generated code, MCP servers, and external responses as untrusted.

Implement a threat model addressing:

- Malicious repositories.
- Prompt injection.
- Malicious generated harnesses.
- Arbitrary code execution.
- Dependency confusion.
- Supply-chain attacks.
- Credential exposure.
- Unauthorized filesystem access.
- Network exfiltration.
- MCP tool poisoning.
- Privilege escalation.
- Resource exhaustion.
- Destructive application operations.

Implement:

- Sandboxed execution.
- Least-privilege permissions.
- Network egress controls.
- Filesystem isolation.
- Execution timeouts.
- Resource limits.
- Approval gates.
- Secret isolation.
- Audit logs.
- Capability-level authorization.
- Signed and verifiable packages.
- Dependency scanning.
- Software bill of materials.
- Secure update procedures.

Use explicit permission classifications for read, write, execute, network, administrative, and destructive operations.

High-risk operations must require explicit authorization.

Never automatically execute unknown generated code with unrestricted host permissions.

Provide a clear distinction between analyzing software and interacting with or modifying it.

Respect applicable intellectual property, licensing, authorization, and privacy requirements.

## 6. TECHNICAL FOUNDATION

Evaluate the following stack as an initial proposal.

Backend:

- Node.js.
- TypeScript.
- Fastify.

Frontend:

- Next.js.
- TypeScript.
- Modern responsive interface.

Database:

- SQLite for initial local development.
- PostgreSQL for multi-user and hosted deployments.
- Drizzle ORM.

Protocol:

- Official MCP TypeScript SDK.
- Standardized capability schemas.

Execution:

- Docker or Podman.
- Isolated worker processes.
- Extensible execution providers.

Testing:

- Vitest.
- Integration testing.
- End-to-end testing.
- Security testing.
- Contract testing.

Deployment:

- Docker Compose.
- Local workstation deployment.
- Raspberry Pi-compatible architecture where practical.
- Cloud deployment compatibility.

Do not accept this stack blindly.

Research current compatibility, licensing, resource requirements, maintenance status, and architectural suitability.

Document all major decisions in Architecture Decision Records.

Optimize for modularity, maintainability, portability, security, and long-term extensibility.

## 7. PREMIUM USER EXPERIENCE

CAPFORGE should look and feel like a premium developer infrastructure platform.

Do not produce a generic administration dashboard.

Establish a distinctive visual identity for CAPFORGE.

Design direction:

- Sophisticated dark interface.
- Deep navy and graphite surfaces.
- Restrained cyan, teal, and violet accents.
- Detailed capability visualization.
- Elegant typography.
- High-quality interaction states.
- Subtle motion.
- Clear system status indicators.
- Excellent information hierarchy.

The interface should communicate engineering precision and technical sophistication.

Develop the following dashboard concepts:

1. Forge Overview.
2. Target Discovery.
3. Reverse Engineering Workspace.
4. Harness Generation Workspace.
5. Capability Graph Explorer.
6. MCP Gateway Manager.
7. Capability Registry.
8. Execution Monitor.
9. Security and Permissions Center.
10. Package Management.
11. System Settings.

Include meaningful loading, error, empty, success, and failure states.

All visible controls must perform real actions.

Avoid fake metrics, fabricated activity, placeholder functionality presented as complete, and decorative controls that do nothing.

## 8. REPOSITORY CREATION AND ENGINEERING DOCUMENTATION

Create a completely NEW GitHub repository:

Organization:
O-MetaMatrixLabs-O

Repository:
CAPFORGE

Use a private repository initially unless the owner explicitly authorizes otherwise.

Do not modify unrelated existing repositories.

Before creating the repository, check whether it already exists.

Create a clean, professional repository structure.

Required documentation:

- README.md
- LICENSE
- CONTRIBUTING.md
- CODE_OF_CONDUCT.md
- SECURITY.md
- CHANGELOG.md
- ROADMAP.md
- ARCHITECTURE.md
- THREAT_MODEL.md
- DEVELOPMENT.md
- DEPLOYMENT.md
- TESTING.md
- GOVERNANCE.md

Create dedicated directories:

```
docs/
architecture/
adr/
research/
security/
api/
protocols/
development/
deployment/
whitepaper/
business/
funding/
specs/
capability-specification/
package-format/
execution-contracts/
mcp-integration/
apps/
packages/
engines/
adapters/
workers/
tests/
scripts/
examples/
```

Refine the structure as necessary.

Every important architectural decision must be documented.

Every generated or integrated component must have clear ownership, purpose, dependencies, interfaces, and testing requirements.

Include diagrams using Mermaid where useful.

Document how a new developer can clone, install, configure, test, and run CAPFORGE.

Maintain an implementation status matrix distinguishing:

- Planned.
- In research.
- In development.
- Implemented.
- Tested.
- Verified.
- Deferred.
- Unsupported.

Never describe unimplemented functionality as complete.

## 9. TECHNICAL WHITEPAPER

Create a professionally written technical whitepaper suitable for prospective technical collaborators, grant reviewers, sponsors, strategic partners, and potential investors.

Proposed title:
CAPFORGE: Toward Universal Software Capability Discovery and Autonomous Agent Integration

Subtitle:
A Modular Infrastructure for Reverse Engineering, Harness Generation, Native MCP Brokerage, and Reusable Software Capabilities.

The whitepaper must include:

1. Executive summary.
2. The current fragmentation of software-agent integrations.
3. Limitations of manually developed MCP integrations.
4. The emerging need for universal capability infrastructure.
5. Research into REA and CLI-Anything.
6. CAPFORGE's proposed architecture.
7. Three-plane system architecture.
8. Capability Specification.
9. Harness generation methodology.
10. Native MCP architecture.
11. Security and governance.
12. Technical differentiation.
13. Practical applications and use cases.
14. Target developer ecosystem.
15. Open-core business model.
16. Development roadmap.
17. Resource requirements.
18. Funding requirements.
19. Potential economic and ecosystem impact.
20. Risks, limitations, and research challenges.
21. Conclusion and invitation to collaborate.

The document must be technically substantive, not marketing fluff.

Clearly separate existing capabilities, implemented CAPFORGE functionality, proposed capabilities, and long-term research objectives.

Use citations for external research.

Do not invent performance metrics, adoption figures, market size estimates, partnerships, customer testimonials, or competitive advantages that have not been demonstrated.

## 10. FUNDING AND BUSINESS DEVELOPMENT

CAPFORGE is being developed under MetaMatrix Labs LLC.

The objective is to establish a credible foundation for growing MetaMatrix Labs through external funding, strategic partnerships, grants, sponsorships, and commercial opportunities.

Research realistic funding pathways.

Investigate:

- Open-source software grants.
- Developer infrastructure grants.
- AI infrastructure funding.
- Cybersecurity research funding.
- Startup accelerators.
- Technology incubators.
- Cloud infrastructure credits.
- Corporate sponsorship.
- Strategic partnerships.
- Research collaborations.
- Open-source sponsorship platforms.

Investigate programs that are actually accepting applications or have a credible recurring application process.

Identify eligibility requirements, geographic restrictions, application deadlines, funding amounts where verified, and potential restrictions.

Do not imply that funding is guaranteed.

Prepare:

- A. CAPFORGE funding strategy.
- B. MetaMatrix Labs company positioning.
- C. Grant opportunity research report.
- D. Sponsor and partnership proposal.
- E. Investor-oriented executive brief.
- F. Preliminary development budget.
- G. Twelve-month financial and operational roadmap.
- H. Funding allocation proposal.
- I. Commercialization and revenue model.

Evaluate an open-core approach:

- Community edition.
- Self-hosted professional edition.
- Hosted CAPFORGE service.
- Enterprise deployments.
- Managed integration services.
- Private capability registries.
- Premium execution and governance features.

Do not prematurely lock the project into a proprietary model.

Recommend a licensing strategy only after reviewing dependencies, project goals, community expectations, and commercial requirements.

## 11. PRODUCT DIFFERENTIATION

Investigate existing products and open-source projects in adjacent areas:

- MCP server registries.
- AI integration platforms.
- Software reverse-engineering frameworks.
- CLI harness generators.
- Agent orchestration platforms.
- API discovery tools.
- Workflow automation systems.
- Plugin ecosystems.

Develop an honest competitive landscape.

Identify where CAPFORGE offers a meaningful architectural contribution.

Do not claim that CAPFORGE is the first universal integration platform without rigorous research.

Focus on demonstrating the value of a shared capability specification, automated harness construction, validation, and protocol-independent execution.

## 12. DEVELOPMENT PHASES

Execute the project incrementally.

### PHASE 0 — RESEARCH AND FOUNDATIONS

- Audit REA.
- Audit CLI-Anything.
- Audit MCP specifications and SDKs.
- Review licenses.
- Identify architectural opportunities.
- Establish requirements.
- Produce architecture diagrams.
- Create threat model.
- Establish repository.
- Write initial ADRs.
- Produce whitepaper outline.

### PHASE 1 — CORE PLATFORM

- Repository scaffolding.
- Backend foundation.
- Database schema.
- Frontend foundation.
- Dashboard.
- Target/project management.
- Engine interface definitions.
- Basic observability.
- Automated CI.

### PHASE 2 — SOFTWARE DISCOVERY

- Initial target identification.
- REA integration.
- Analysis pipeline.
- Evidence collection.
- Capability mapping.

### PHASE 3 — HARNESS GENERATION

- CLI-Anything-inspired integration.
- Harness templates.
- Generation pipeline.
- Structured operation contracts.
- Functional testing.

### PHASE 4 — CAPABILITY COMPILER

- Capability Specification.
- Shared adapter runtime.
- Capability Package format.
- Versioning.
- Package validation.

### PHASE 5 — MCP INFRASTRUCTURE

- Native MCP server.
- MCP client.
- External server management.
- Dynamic capability registration.
- Authentication.
- Authorization.
- Tool discovery.

### PHASE 6 — SECURITY AND VALIDATION

- Sandbox workers.
- Permission system.
- Audit logs.
- Dependency scanning.
- Package signing.
- Security testing.
- Failure recovery.

### PHASE 7 — EIDOLON INTEGRATION

Develop a dedicated EIDOLON integration adapter.

EIDOLON must be able to:

- Connect to CAPFORGE.
- Discover available capabilities.
- Inspect capability schemas.
- Request authorized execution.
- Receive structured results.
- Track integration versions.
- Reuse previously verified capabilities.

CAPFORGE must remain independent and must not require EIDOLON to function.

### PHASE 8 — ECOSYSTEM AND COMMERCIALIZATION

- Public documentation.
- Developer SDKs.
- Capability package distribution.
- Community contribution model.
- Funding outreach.
- Pilot demonstrations.
- Hosted deployment evaluation.

## 13. ENGINEERING GOVERNANCE

Establish a disciplined development workflow.

Use:

- Feature branches.
- Small reviewable changes.
- Pull requests.
- Automated CI.
- Type checking.
- Linting.
- Unit tests.
- Integration tests.
- Regression tests.
- Security scans.
- Dependency audits.
- Architecture Decision Records.

Maintain a living engineering journal.

Record:

- What was implemented.
- Why decisions were made.
- Which alternatives were rejected.
- What remains incomplete.
- What failed.
- How issues were resolved.
- What should happen next.

Create an independent task list for each engineering discipline.

Delegate parallel research and implementation where appropriate, but avoid conflicting modifications to shared files.

Review all generated code before merging.

Never sacrifice architectural integrity simply to report rapid progress.

## 14. REQUIRED FIRST MILESTONE

The first milestone is not to build every proposed feature.

It is to establish a working vertical slice demonstrating CAPFORGE's central value proposition.

Choose a supported, open-source application with a suitable local test environment.

The system should:

1. Accept the application as a target.
2. Inspect its available functionality.
3. Produce a structured capability map.
4. Generate an operational harness.
5. Compile a Capability Package.
6. Validate the generated operations.
7. Expose those operations through a native MCP server.
8. Allow an external MCP client to discover and invoke an authorized operation.
9. Produce an auditable execution record.

The demonstration must use real application functionality.

Document every limitation.

## 15. ACCEPTANCE CRITERIA

The initial engineering foundation is not complete until:

- The new GitHub repository exists.
- The repository has a professional structure.
- Architecture documentation exists.
- Initial ADRs exist.
- The threat model exists.
- REA and CLI-Anything research has been documented.
- Licensing and dependency assessments have been completed.
- The core interfaces are defined.
- The first working application vertical slice exists or its blockers are explicitly documented.
- Native MCP integration has been demonstrated or its implementation status is accurately reported.
- Automated tests execute successfully.
- CI is operational.
- The whitepaper has a technically defensible first draft.
- Funding research is documented.
- The roadmap contains measurable milestones.

Provide a final implementation report containing:

1. GitHub repository URL.
2. Repository structure.
3. Architecture summary.
4. Implemented features.
5. Test results.
6. Security findings.
7. Outstanding issues.
8. Whitepaper location.
9. Funding research location.
10. Recommended next development tasks.

## 16. FINAL DIRECTIVE

Think ambitiously, but engineer responsibly.

CAPFORGE should be designed as infrastructure that other developers and AI systems can depend on.

Do not settle for a superficial demonstration.

Do not create an elaborate interface around a nonfunctional backend.

Do not produce documentation that describes capabilities that do not exist.

Do not introduce unnecessary dependencies or services.

Do not compromise security for convenience.

Do not confuse generated code with verified functionality.

Prioritize the smallest complete, functional, testable architecture capable of demonstrating the platform's central vision.

Preserve all research, engineering decisions, and development artifacts in the new GitHub repository.

Work autonomously within authorized permissions, and request approval before destructive actions, external financial commitments, public releases, or irreversible changes.

The ultimate objective is to build CAPFORGE into a standalone, extensible capability infrastructure platform that allows AI agents to discover, understand, operate, and integrate software that they were never originally designed to use.

Build the foundation as though MetaMatrix Labs intends to maintain, expand, commercialize, and support CAPFORGE for years to come.

REA reference: https://github.com/morluto/rea
