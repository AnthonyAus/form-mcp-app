# Spec Delta

## Purpose

How answers get from the form back to the conversation: what sending records, how a waiting agent is resumed the
moment they arrive, what happens when nobody is waiting, and when a form stops taking answers.

## ADDED Requirements

### Requirement: Sending records an ask's answers

Sending a filled form SHALL record its answers against the ask that drew it, and SHALL report back whether they were
accepted.

#### Scenario: A form is sent

- **WHEN** a person fills in a drawn form and sends it
- **THEN** the server holds those answers under that ask and the form shows that they were received

### Requirement: A waiting agent is resumed by the answers

A call waiting for answers SHALL return them as JSON the moment the form is sent, so the conversation continues on its
own without the person having to say that answers arrived.

#### Scenario: The agent is parked and the person sends

- **WHEN** an agent is waiting for answers and the person sends the form
- **THEN** the waiting call returns with the answers as JSON in that same turn, and the agent needs no further prompt

#### Scenario: Several questions asked at once

- **WHEN** answers arrive for fields spread across sections, nested objects and repeatable rows
- **THEN** the returned JSON carries the same nesting the contract declared, not a flat list

### Requirement: A wait has an end

A wait SHALL stop after the time it was given and SHALL say that no answers arrived, rather than waiting forever, and
an agent SHALL be able to wait again for the same ask.

#### Scenario: Nobody answers in time

- **WHEN** an agent waits for answers with a timeout and the form is not sent within it
- **THEN** the wait ends saying the form is still open, and the answers are still collected if the person sends later

#### Scenario: Waiting again

- **WHEN** an agent waits a second time for an ask whose form is still open
- **THEN** the second wait is served the same way as the first

### Requirement: Answers are checked again when they arrive

The server SHALL check arriving answers against the contract before recording them, and SHALL refuse answers that do
not satisfy it, telling the form what is wrong instead of recording them.

#### Scenario: An answer that breaks the contract

- **WHEN** an answer arrives with a value of the wrong type, or missing a value the contract requires
- **THEN** nothing is recorded, the form is told which answer failed, and the person's entries are kept so they can
  fix it

### Requirement: Answers are readable after the fact

The server SHALL return the answers of an ask at any time after they arrive, whether or not anything was waiting when
they did.

#### Scenario: A form answered while nothing was waiting

- **WHEN** a person sends a form and no agent was waiting for it
- **THEN** the answers are held and a later read returns them

### Requirement: A form stops taking answers when its ask ends

A form SHALL refuse further answers once its ask has been answered, once the contract behind it has been replaced by
another, or once the conversation has moved on.

#### Scenario: Sent twice

- **WHEN** a person sends a form whose ask already holds answers
- **THEN** the second send is refused, saying the form has already been answered

#### Scenario: A replaced form

- **WHEN** a new ask is made while an older form is still on screen
- **THEN** the older form refuses to send, because its questions are no longer the ones being asked

### Requirement: Hidden questions are not answered

Answers SHALL carry only the questions that were visible, so a question a condition hid never reaches the agent as an
empty value.

#### Scenario: A condition removed a question

- **WHEN** a contract hides a field by condition and the form is sent
- **THEN** the answers contain no entry for that field

### Requirement: Answers are not written to disk

The server SHALL hold contracts and answers only for as long as it runs, and SHALL NOT persist them to a file, so a
conversation's answers leave with it.

#### Scenario: The server is stopped

- **WHEN** the server stops while an unanswered form is open
- **THEN** nothing about that form or its questions has been left on disk
