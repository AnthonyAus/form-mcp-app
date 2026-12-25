# Spec Delta

## Purpose

The guidance the server serves about its own use, and the promise that the tools, arguments and behaviour it describes
are the ones that actually exist.

## ADDED Requirements

### Requirement: Guidance is served as a skill where skills exist

The server SHALL declare the skills extension, SHALL list and describe its skill, and SHALL serve the skill's files
through resource reads, so a host that speaks the extension can load the guidance without anything being installed.

#### Scenario: A host that supports skills

- **WHEN** a host asks the server to list its skills
- **THEN** it is given one skill with a name, a description saying when to use it, and a resource address its files
  can be read from

#### Scenario: A host that reads the files

- **WHEN** a host reads the guidance resource named by the skill
- **THEN** it is given the guidance text, and the file it is given matches what the skill entry described

### Requirement: Guidance reaches hosts that have no skills extension

The same guidance SHALL be reachable as a prompt and as a resource on any host, so the advice does not depend on the
host supporting the extension.

#### Scenario: A host with only MCP

- **WHEN** a host that does not speak the skills extension asks what the server offers
- **THEN** it can still find the guidance as a prompt or a resource, saying the same thing the skill does

### Requirement: The guidance describes the server that is running

The guidance SHALL name only tools and arguments that the server actually serves, and the server SHALL be checked
against that promise, so guidance that has drifted is caught rather than followed.

#### Scenario: A tool is renamed

- **WHEN** the guidance names a tool or argument the server does not serve
- **THEN** the check fails, rather than the guidance being served with a name that leads nowhere

#### Scenario: The guidance is served

- **WHEN** a host loads the skill
- **THEN** every tool, argument and call it names is one the running server answers

### Requirement: The guidance says how answers come back

The guidance SHALL tell an agent that a form is drawn only once its announcing call has returned, that answers arrive
by resuming a call that is waiting for them, and that parking in that wait is what lets a conversation continue
without the person prompting again.

#### Scenario: An agent that has never used the server

- **WHEN** an agent reads the guidance before asking
- **THEN** it knows to ask, then wait, and that the wait is what delivers the answers into the conversation

#### Scenario: An agent that ends its turn instead

- **WHEN** an agent asks and ends its turn without waiting
- **THEN** the guidance has told it the answers will sit unread until it comes back for them
