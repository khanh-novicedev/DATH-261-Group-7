# Class2Life API List

The API spec for the Class2Life backend, converted from `Class2Life_API_List.xlsx`. It lists 49 endpoints, in the frontend dev's column order (Category, Method, Endpoint, Description, Body, Response, Path Variable, Query Param, Header, Error code, linked UI section), plus Roles, Owner and Source.

**How to read it**
- Every response is wrapped as described in Conventions. Each endpoint shows only the `data` part.
- **Source:** `FE list` = in the frontend dev's service list; `Guide` = from the team guide's decisions; `Added` = needed by the UI or the brief but missing from both, to be confirmed.
- **Roles** use the frontend's words: Student = `LEARNER`, Teacher = `INSTRUCTOR`, Admin = `ADMIN`.
- The frontend dev fills in the **UI section** column of the index.
- Error code names are suggestions. The owner of each endpoint confirms the codes it returns.

## Summary

| Owner | Endpoints |
|---|---|
| Khanh Phat | 21 |
| Trung Kien | 15 |
| Leader | 13 |
| **Total** | **49** |

| Category | Endpoints |
|---|---|
| 1. Authentication & Authorization | 12 |
| 2. Course & Content Management | 7 |
| 3. Enrolment & Progress Tracking | 5 |
| 4. Assignments & Assessments | 9 |
| 5. Interaction & Moderation | 9 |
| 6. Real-Time Classroom (Advanced) | 7 |

| Source | Endpoints |
|---|---|
| FE list | 33 |
| Guide | 1 |
| Added | 15 |

## Conventions

| Topic | Rule |
|---|---|
| **Status** | Proposed on 2026-10-13 from the team guide (week 1 decisions) and the frontend dev's service list. Owners confirm their own endpoints; error code names are suggestions. |
| **Base path** | `/api/...`, plural and lowercase, for example `/api/courses/{courseId}`. Actions on a resource are sub-paths (for example `/api/courses/{courseId}/enrolment`). |
| **Auth header** | `Authorization: Bearer <accessToken>` on every endpoint except the ones marked Public. |
| **Auth header** | `Authorization: Bearer <accessToken>` on every endpoint except the ones marked Public. |
| **Tokens** | The access token lasts 15 minutes. The refresh token lasts 7 days and is stored in Redis. On `401 TOKEN_EXPIRED` the frontend calls `/api/auth/refresh` and retries. |
| **Success response** | `{ "success": true, "message": "...", "data": ... }` with HTTP 200, or 201 when a POST creates something. Each endpoint below shows only the `data` part. |
| **Error response** | `{ "success": false, "message": "...", "errorCode": "EMAIL_ALREADY_EXISTS" }`. `errorCode` is UPPER_SNAKE_CASE. For `VALIDATION_ERROR` the message names the invalid fields. |
| **HTTP status codes** | 200 OK, 201 Created, 400 validation or business rule, 401 not logged in or expired token, 403 forbidden or suspended account, 404 not found, 409 conflict (duplicate, already done, still in use). The frontend redirects 401 and 403 differently. |
| **Pages** | `data = { items, page, size, totalElements, totalPages }`. `page` starts at 0. Default size 20 and maximum 100 (proposed). |
| **Ids and dates** | Ids are UUID strings. Dates are ISO-8601 date-times without a zone, for example `2026-11-01T23:59:00`, in Vietnam time (proposed). |
| **JSON names** | camelCase field names. Enum values are UPPER_CASE strings, for example `IN_PROGRESS`. |
| **Roles** | This document uses the frontend's words: Student = `LEARNER`, Teacher = `INSTRUCTOR`, Admin = `ADMIN`. Login and profile responses include `role`. |
| **Never returned** | `passwordHash`, and `isCorrect` on quiz options for learners. The refresh token is returned only by login. |
| **Passwords** | At least 8 characters (proposed). Stored hashed with BCrypt. |
| **Files** | Uploaded to the backend and stored in MinIO through `FileStorageService`. Lesson material uses `POST /api/files`; assignment files go straight to the submission endpoint. |
| **Real-time** | The live classroom uses STOMP over WebSocket. Destinations, frames and payloads are in [Live classroom message contract (STOMP)](#live-classroom-message-contract-stomp), after API-48. |

## Endpoint index

| ID | Method | Endpoint | Roles | Owner | Source | UI section (frontend fills in) |
|---|---|---|---|---|---|---|
| API-01 | POST | `/api/auth/register` | Public | Khanh Phat | FE list | Register page (example) |
| API-02 | POST | `/api/auth/login` | Public | Khanh Phat | FE list |  |
| API-03 | POST | `/api/auth/refresh` | Public (needs a refresh token) | Khanh Phat | Guide |  |
| API-04 | POST | `/api/auth/logout` | Student, Teacher, Admin | Khanh Phat | Added |  |
| API-05 | POST | `/api/auth/forgot-password` | Public | Khanh Phat | FE list |  |
| API-06 | POST | `/api/auth/reset-password` | Public | Khanh Phat | Added |  |
| API-07 | GET | `/api/users/me` | Student, Teacher, Admin | Leader | FE list |  |
| API-08 | PUT | `/api/users/me` | Student, Teacher, Admin | Leader | FE list |  |
| API-09 | GET | `/api/users` | Admin | Leader | Added |  |
| API-10 | PATCH | `/api/users/{userId}/status` | Admin | Leader | FE list |  |
| API-11 | GET | `/api/audit-logs` | Admin | Leader | FE list |  |
| API-12 | POST | `/api/courses` | Teacher | Trung Kien | FE list |  |
| API-13 | PUT | `/api/courses/{courseId}` | Teacher | Trung Kien | FE list |  |
| API-14 | PATCH | `/api/courses/{courseId}/status` | Teacher, Admin | Trung Kien | FE list |  |
| API-15 | DELETE | `/api/courses/{courseId}` | Teacher, Admin | Trung Kien | FE list |  |
| API-16 | GET | `/api/courses` | Student, Teacher, Admin | Trung Kien | FE list |  |
| API-17 | GET | `/api/courses/{courseId}` | Student, Teacher, Admin | Trung Kien | FE list |  |
| API-18 | POST | `/api/files` | Teacher | Trung Kien | Added |  |
| API-19 | POST | `/api/courses/{courseId}/enrolment` | Student | Khanh Phat | FE list |  |
| API-20 | DELETE | `/api/courses/{courseId}/enrolment` | Student | Khanh Phat | Added |  |
| API-21 | GET | `/api/enrolments` | Student | Khanh Phat | FE list |  |
| API-22 | PUT | `/api/courses/{courseId}/progress/lessons/{lessonId}` | Student | Khanh Phat | FE list |  |
| API-23 | GET | `/api/courses/{courseId}/progress` | Student | Khanh Phat | FE list |  |
| API-24 | GET | `/api/metrics/courses` | Teacher, Admin | Khanh Phat | FE list |  |
| API-25 | POST | `/api/lessons/{lessonId}/assignments` | Teacher | Trung Kien | FE list |  |
| API-26 | GET | `/api/lessons/{lessonId}/assignments` | Student, Teacher, Admin | Trung Kien | Added |  |
| API-27 | GET | `/api/assignments/{assignmentId}/questions` | Student | Trung Kien | Added |  |
| API-28 | POST | `/api/assignments/{assignmentId}/attempts` | Student | Trung Kien | FE list |  |
| API-29 | POST | `/api/assignments/{assignmentId}/submissions` | Student | Trung Kien | FE list |  |
| API-30 | GET | `/api/assignments/{assignmentId}/submissions` | Teacher | Trung Kien | FE list |  |
| API-31 | PUT | `/api/submissions/{submissionId}/grade` | Teacher | Trung Kien | FE list |  |
| API-32 | GET | `/api/assignments/{assignmentId}/results` | Student | Trung Kien | FE list |  |
| API-33 | GET | `/api/lessons/{lessonId}/qna` | Student, Teacher, Admin | Khanh Phat | Added |  |
| API-34 | POST | `/api/lessons/{lessonId}/qna` | Student, Teacher | Khanh Phat | FE list |  |
| API-35 | POST | `/api/qna/{qnaId}/replies` | Student, Teacher | Khanh Phat | FE list |  |
| API-36 | POST | `/api/reports` | Student, Teacher | Khanh Phat | FE list |  |
| API-37 | GET | `/api/reports` | Admin | Khanh Phat | Added |  |
| API-38 | PUT | `/api/reports/{reportId}/resolve` | Admin | Khanh Phat | FE list |  |
| API-39 | GET | `/api/notifications` | Student (Teacher and Admin later) | Khanh Phat | FE list |  |
| API-40 | PUT | `/api/notifications/{notificationId}/read` | Student | Khanh Phat | Added |  |
| API-41 | PUT | `/api/notifications/read-all` | Student | Khanh Phat | Added |  |
| API-42 | POST | `/api/live` | Teacher | Leader | FE list |  |
| API-43 | GET | `/api/lessons/{lessonId}/live-sessions` | Student, Teacher | Leader | Added |  |
| API-44 | GET | `/api/live-sessions/{sessionId}` | Student, Teacher | Leader | FE list |  |
| API-45 | PATCH | `/api/live-sessions/{sessionId}/status` | Teacher | Leader | Added |  |
| API-46 | POST | `/api/live-sessions/{sessionId}/whiteboard/save` | Teacher (or the system) | Leader | FE list |  |
| API-47 | POST | `/api/live-sessions/{sessionId}/feedbacks` | Student | Leader | Added |  |
| API-48 | GET | `/api/live-sessions/{sessionId}/history` | Student, Teacher | Leader | FE list |  |
| API-50 | GET | `/api/live-sessions/{sessionId}/rooms/{roomId}/state` | Student, Teacher | Leader | Added |  |
| API-51 | GET | `/api/courses/{courseId}/learners` | Teacher, Admin | Leader | Added |  |
| API-49 | GET | `/api/users/{userId}` | Admin | Leader | Added |  |

## Endpoint details

### 1. Authentication & Authorization

#### API-01: POST `/api/auth/register`

**Roles:** Public · **Owner:** Khanh Phat · **Source:** FE list

Create a new account. Only LEARNER and INSTRUCTOR can self-register; ADMIN accounts come from seed data. The password is stored hashed (BCrypt).

| | |
|---|---|
| Path variables | none |
| Query params | none |
| Headers | `Content-Type: application/json` |

**Body**

```json
{
  "fullName": "Nguyen Van A",
  "email": "a@example.com",
  "password": "Passw0rd!",
  "role": "LEARNER"
}
```

**Response (201), the `data` part**

```json
{
  "id": "uuid",
  "fullName": "Nguyen Van A",
  "email": "a@example.com",
  "role": "LEARNER",
  "status": "ACTIVE"
}
```

**Errors**

- 400 `VALIDATION_ERROR`: bad email, short password, role ADMIN
- 409 `EMAIL_ALREADY_EXISTS`

#### API-02: POST `/api/auth/login`

**Roles:** Public · **Owner:** Khanh Phat · **Source:** FE list

Check email and password. Returns an access token (15 minutes), a refresh token (7 days, stored in Redis) and the user's role. Suspended accounts are refused.

| | |
|---|---|
| Path variables | none |
| Query params | none |
| Headers | `Content-Type: application/json` |

**Body**

```json
{
  "email": "a@example.com",
  "password": "Passw0rd!"
}
```

**Response (200), the `data` part**

```json
{
  "accessToken": "jwt",
  "refreshToken": "token",
  "expiresIn": 900,
  "user": {
    "id": "uuid",
    "fullName": "...",
    "email": "...",
    "role": "LEARNER"
  }
}
```

**Errors**

- 400 `VALIDATION_ERROR`
- 401 `INVALID_CREDENTIALS`
- 403 `ACCOUNT_SUSPENDED`

#### API-03: POST `/api/auth/refresh`

**Roles:** Public (needs a refresh token) · **Owner:** Khanh Phat · **Source:** Guide

Exchange a valid refresh token for a new access token. The frontend calls it when a request fails with 401 TOKEN_EXPIRED.

| | |
|---|---|
| Path variables | none |
| Query params | none |
| Headers | `Content-Type: application/json` |

**Body**

```json
{
  "refreshToken": "token"
}
```

**Response (200), the `data` part**

```json
{
  "accessToken": "jwt",
  "expiresIn": 900
}
```

**Errors**

- 401 `INVALID_REFRESH_TOKEN`
- 403 `ACCOUNT_SUSPENDED`

#### API-04: POST `/api/auth/logout`

**Roles:** Student, Teacher, Admin · **Owner:** Khanh Phat · **Source:** Added

Delete the refresh token from Redis so it can no longer be used. The access token simply expires.

| | |
|---|---|
| Path variables | none |
| Query params | none |
| Headers | `Authorization: Bearer <accessToken>`; `Content-Type: application/json` |

**Body**

```json
{
  "refreshToken": "token"
}
```

**Response (200), the `data` part**

`data = null`

**Errors**

- 401 `UNAUTHORIZED`

#### API-05: POST `/api/auth/forgot-password`

**Roles:** Public · **Owner:** Khanh Phat · **Source:** FE list

Recover Password, step 1. Always answers 200, so nobody can find out which emails exist. If the email exists, a random token is created, only its hash is stored in password_resets, and a link is sent (in development the link is written to the log).

| | |
|---|---|
| Path variables | none |
| Query params | none |
| Headers | `Content-Type: application/json` |

**Body**

```json
{
  "email": "a@example.com"
}
```

**Response (200), the `data` part**

`data = null (message: "If the email exists, a reset link was sent")`

**Errors**

- 400 `VALIDATION_ERROR`

#### API-06: POST `/api/auth/reset-password`

**Roles:** Public · **Owner:** Khanh Phat · **Source:** Added

Recover Password, step 2. Set a new password using the token from the reset link. A token works once and expires (sets used_at).

| | |
|---|---|
| Path variables | none |
| Query params | none |
| Headers | `Content-Type: application/json` |

**Body**

```json
{
  "token": "token-from-link",
  "newPassword": "NewPassw0rd!"
}
```

**Response (200), the `data` part**

`data = null`

**Errors**

- 400 `INVALID_RESET_TOKEN`: unknown, expired or already used
- 400 `VALIDATION_ERROR`

#### API-07: GET `/api/users/me`

**Roles:** Student, Teacher, Admin · **Owner:** Leader · **Source:** FE list

Profile of the logged-in user.

| | |
|---|---|
| Path variables | none |
| Query params | none |
| Headers | `Authorization: Bearer <accessToken>` |

**Body:** none

**Response (200), the `data` part**

```json
{
  "id": "uuid",
  "fullName": "...",
  "email": "...",
  "role": "LEARNER",
  "status": "ACTIVE",
  "createdAt": "2026-10-13T09:00:00"
}
```

**Errors**

- 401 `UNAUTHORIZED`
- 401 `TOKEN_EXPIRED`

#### API-08: PUT `/api/users/me`

**Roles:** Student, Teacher, Admin · **Owner:** Leader · **Source:** FE list

Update the logged-in user's profile. Only fullName can change (email, role and status cannot).

| | |
|---|---|
| Path variables | none |
| Query params | none |
| Headers | `Authorization: Bearer <accessToken>`; `Content-Type: application/json` |

**Body**

```json
{
  "fullName": "Nguyen Van B"
}
```

**Response (200), the `data` part**

`data = the updated profile (same shape as Get Profile)`

**Errors**

- 400 `VALIDATION_ERROR`
- 401 `UNAUTHORIZED`

#### API-09: GET `/api/users`

**Roles:** Admin · **Owner:** Leader · **Source:** Added

Admin user list for account management.

| | |
|---|---|
| Path variables | none |
| Query params | page, size, keyword (name or email), role, status, sort (`field,asc` or `field,desc`; field is one of `id`, `fullName`, `email`, `role`, `status`, `createdAt`, case-sensitive) |
| Headers | `Authorization: Bearer <accessToken>` |

**Body:** none

**Response (200), the `data` part**

```json
{
  "items": [
    {
      "id": "uuid",
      "fullName": "...",
      "email": "...",
      "role": "LEARNER",
      "status": "ACTIVE",
      "createdAt": "..."
    }
  ],
  "page": 0,
  "size": 20,
  "totalElements": 0,
  "totalPages": 0
}
```

**Errors**

- 400 `INVALID_SORT_FIELD`: `sort` names a field not in the list above
- 403 `FORBIDDEN`

#### API-10: PATCH `/api/users/{userId}/status`

**Roles:** Admin · **Owner:** Leader · **Source:** FE list

Suspend or reactivate an account. Writes an audit row. A suspended user cannot log in (403 ACCOUNT_SUSPENDED) and their refresh tokens are deleted. An admin cannot suspend their own account.

| | |
|---|---|
| Path variables | `userId` |
| Query params | none |
| Headers | `Authorization: Bearer <accessToken>`; `Content-Type: application/json` |

**Body**

```json
{
  "status": "SUSPENDED"
}
```

**Response (200), the `data` part**

```json
{
  "id": "uuid",
  "status": "SUSPENDED"
}
```

**Errors**

- 400 `VALIDATION_ERROR`: including own account
- 403 `FORBIDDEN`
- 404 `USER_NOT_FOUND`

#### API-11: GET `/api/audit-logs`

**Roles:** Admin · **Owner:** Leader · **Source:** FE list

History of important admin actions, newest first.

| | |
|---|---|
| Path variables | none |
| Query params | page, size, action, actorId, from, to (ISO dates) |
| Headers | `Authorization: Bearer <accessToken>` |

**Body:** none

**Response (200), the `data` part**

```json
{
  "items": [
    {
      "id": "uuid",
      "actor": {
        "id": "uuid",
        "fullName": "..."
      },
      "action": "SUSPEND_USER",
      "entityType": "app_users",
      "entityId": "uuid",
      "createdAt": "..."
    }
  ],
  "page": 0,
  "size": 20,
  "totalElements": 0,
  "totalPages": 0
}
```

**Errors**

- 403 `FORBIDDEN`

#### API-49: GET `/api/users/{userId}`

**Roles:** Admin · **Owner:** Leader · **Source:** Added

Admin views one account's details by id (belongs with the users group, API-07 to API-10; numbered 49 so the existing ids stay put). Same fields as Get Profile. The admin user-detail page can be opened by URL or refreshed, with no user list in memory to read from, so it needs its own fetch-by-id. `me` is not accepted here; the logged-in user's own profile is API-07.

| | |
|---|---|
| Path variables | `userId` |
| Query params | none |
| Headers | `Authorization: Bearer <accessToken>` |

**Body:** none

**Response (200), the `data` part**

```json
{
  "id": "uuid",
  "fullName": "...",
  "email": "...",
  "role": "LEARNER",
  "status": "ACTIVE",
  "createdAt": "2026-10-13T09:00:00"
}
```

**Errors**

- 403 `FORBIDDEN`
- 404 `USER_NOT_FOUND`

### 2. Course & Content Management

#### API-12: POST `/api/courses`

**Roles:** Teacher · **Owner:** Trung Kien · **Source:** FE list

Create a course, optionally with its lessons nested in the body (lessons are managed through the course API). DRAFT courses are hidden from the catalogue. The instructor is the logged-in user.

| | |
|---|---|
| Path variables | none |
| Query params | none |
| Headers | `Authorization: Bearer <accessToken>`; `Content-Type: application/json` |

**Body**

```json
{
  "title": "Teamwork basics",
  "description": "...",
  "category": "Teamwork",
  "prerequisites": "None",
  "status": "DRAFT",
  "lessons": [
    {
      "sequenceNumber": 1,
      "title": "Intro",
      "type": "VIDEO",
      "contentUrl": "https://..."
    }
  ]
}
```

**Response (201), the `data` part**

`data = full course (same shape as Get Course Details, owner view) with the new id and lesson ids`

**Errors**

- 400 `VALIDATION_ERROR`: duplicate sequenceNumber, status HIDDEN
- 403 `FORBIDDEN`

#### API-13: PUT `/api/courses/{courseId}`

**Roles:** Teacher · **Owner:** Trung Kien · **Source:** FE list

Update the course information and its lessons. The lessons in the body replace the stored list: with an id = update, without an id = add, a stored lesson missing from the body = delete. Only the owner may update.

| | |
|---|---|
| Path variables | `courseId` |
| Query params | none |
| Headers | `Authorization: Bearer <accessToken>`; `Content-Type: application/json` |

**Body:** Same as Create Course; each existing lesson also carries its "id"

**Response (200), the `data` part**

`data = full course (same shape as Get Course Details, owner view)`

**Errors**

- 400 `VALIDATION_ERROR`
- 403 `FORBIDDEN`
- 404 `COURSE_NOT_FOUND`
- 409 `LESSON_IN_USE`: a lesson to delete has progress, assignments or live sessions

#### API-14: PATCH `/api/courses/{courseId}/status`

**Roles:** Teacher, Admin · **Owner:** Trung Kien · **Source:** FE list

Publish, set back to draft, or hide a course. Allowed for the owner, or an Admin (an admin action writes an audit row).

| | |
|---|---|
| Path variables | `courseId` |
| Query params | none |
| Headers | `Authorization: Bearer <accessToken>`; `Content-Type: application/json` |

**Body**

```json
{
  "status": "HIDDEN"
}
```

**Response (200), the `data` part**

```json
{
  "id": "uuid",
  "status": "HIDDEN"
}
```

**Errors**

- 400 `VALIDATION_ERROR`
- 403 `FORBIDDEN`
- 404 `COURSE_NOT_FOUND`

#### API-15: DELETE `/api/courses/{courseId}`

**Roles:** Teacher, Admin · **Owner:** Trung Kien · **Source:** FE list

Delete a course that has no enrolments; otherwise hide it instead. Owner or Admin (an admin delete writes an audit row).

| | |
|---|---|
| Path variables | `courseId` |
| Query params | none |
| Headers | `Authorization: Bearer <accessToken>` |

**Body:** none

**Response (200), the `data` part**

`data = null`

**Errors**

- 403 `FORBIDDEN`
- 404 `COURSE_NOT_FOUND`
- 409 `COURSE_HAS_ENROLMENTS`
- 409 `LESSON_IN_USE`: a lesson has assignments, Q&A or live sessions (hide the course instead)

#### API-16: GET `/api/courses`

**Roles:** Student, Teacher, Admin · **Owner:** Trung Kien · **Source:** FE list

Course catalogue with search, filter and pagination. Students see only PUBLISHED courses. Teachers see published courses, or their own (including drafts) with mine=true. Admins see all.

| | |
|---|---|
| Path variables | none |
| Query params | page, size, keyword (title), category, status (Admin only), mine (true = my courses) |
| Headers | `Authorization: Bearer <accessToken>` |

**Body:** none

**Response (200), the `data` part**

```json
{
  "items": [
    {
      "id": "uuid",
      "title": "...",
      "description": "...",
      "category": "...",
      "status": "PUBLISHED",
      "instructor": {
        "id": "uuid",
        "fullName": "..."
      },
      "lessonCount": 8
    }
  ],
  "page": 0,
  "size": 20,
  "totalElements": 0,
  "totalPages": 0
}
```

**Errors**

- 401 `UNAUTHORIZED`

#### API-17: GET `/api/courses/{courseId}`

**Roles:** Student, Teacher, Admin · **Owner:** Trung Kien · **Source:** FE list

Course details. Enrolled students, the owner and admins get everything, including lesson content URLs. Everyone else gets title, description, category, prerequisites and the syllabus (lesson titles and order only, no content URLs). Students cannot see DRAFT or HIDDEN courses (404).

| | |
|---|---|
| Path variables | `courseId` |
| Query params | none |
| Headers | `Authorization: Bearer <accessToken>` |

**Body:** none

**Response (200), the `data` part**

```json
{
  "id": "uuid",
  "title": "...",
  "description": "...",
  "category": "...",
  "status": "PUBLISHED",
  "prerequisites": "...",
  "instructor": {
    "id": "uuid",
    "fullName": "..."
  },
  "enrolled": true,
  "lessons": [
    {
      "id": "uuid",
      "sequenceNumber": 1,
      "title": "...",
      "type": "VIDEO",
      "contentUrl": "..."
    }
  ]
}
```

Note: contentUrl is left out when the caller is not enrolled

**Errors**

- 401 `UNAUTHORIZED`
- 404 `COURSE_NOT_FOUND`

#### API-18: POST `/api/files`

**Roles:** Teacher · **Owner:** Trung Kien · **Source:** Added

Upload lesson material (video, slides, document) to MinIO through FileStorageService. Returns a permanent public URL (decided 2026-11-10: anonymous GetObject only, the bucket cannot be listed) to put in a lesson's contentUrl. Allowed: PDF, MP4/WebM, PPT/PPTX, DOC/DOCX, JPEG/PNG/GIF/WebP, max 10 MB.

| | |
|---|---|
| Path variables | none |
| Query params | none |
| Headers | `Authorization: Bearer <accessToken>`; `Content-Type: multipart/form-data` |

**Body:** multipart/form-data with one field: file

**Response (201), the `data` part**

```json
{
  "fileUrl": "https://...",
  "fileName": "slides.pdf",
  "size": 12345
}
```

**Errors**

- 400 `INVALID_FILE`: empty, wrong type or too large
- 403 `FORBIDDEN`

### 3. Enrolment & Progress Tracking

#### API-19: POST `/api/courses/{courseId}/enrolment`

**Roles:** Student · **Owner:** Khanh Phat · **Source:** FE list

The logged-in learner enrols in a PUBLISHED course.

| | |
|---|---|
| Path variables | `courseId` |
| Query params | none |
| Headers | `Authorization: Bearer <accessToken>` |

**Body:** none

**Response (201), the `data` part**

```json
{
  "enrolmentId": "uuid",
  "courseId": "uuid",
  "completionStatus": "IN_PROGRESS",
  "enrolledAt": "..."
}
```

**Errors**

- 400 `COURSE_NOT_PUBLISHED`
- 403 `FORBIDDEN`: only learners enrol
- 404 `COURSE_NOT_FOUND`
- 409 `ALREADY_ENROLLED`

#### API-20: DELETE `/api/courses/{courseId}/enrolment`

**Roles:** Student · **Owner:** Khanh Phat · **Source:** Added

The learner leaves a course. Their lesson progress in that course is deleted too.

| | |
|---|---|
| Path variables | `courseId` |
| Query params | none |
| Headers | `Authorization: Bearer <accessToken>` |

**Body:** none

**Response (200), the `data` part**

`data = null`

**Errors**

- 404 `ENROLMENT_NOT_FOUND`

#### API-21: GET `/api/enrolments`

**Roles:** Student · **Owner:** Khanh Phat · **Source:** FE list

Courses the learner is taking or has completed.

| | |
|---|---|
| Path variables | none |
| Query params | status (IN_PROGRESS or COMPLETED), page, size |
| Headers | `Authorization: Bearer <accessToken>` |

**Body:** none

**Response (200), the `data` part**

```json
{
  "items": [
    {
      "enrolmentId": "uuid",
      "course": {
        "id": "uuid",
        "title": "...",
        "category": "..."
      },
      "completionStatus": "IN_PROGRESS",
      "progressPercent": 37,
      "lastPositionLessonId": "uuid",
      "enrolledAt": "..."
    }
  ],
  "page": 0,
  "size": 20,
  "totalElements": 0,
  "totalPages": 0
}
```

**Errors**

- 401 `UNAUTHORIZED`

#### API-22: PUT `/api/courses/{courseId}/progress/lessons/{lessonId}`

**Roles:** Student · **Owner:** Khanh Phat · **Source:** FE list

Save the learner's position. isCompleted=false only records the lesson as the last position (the Continue button); true also marks it complete. When every lesson is complete the enrolment becomes COMPLETED.

| | |
|---|---|
| Path variables | `courseId`, `lessonId` |
| Query params | none |
| Headers | `Authorization: Bearer <accessToken>`; `Content-Type: application/json` |

**Body**

```json
{
  "isCompleted": true
}
```

**Response (200), the `data` part**

```json
{
  "lessonId": "uuid",
  "isCompleted": true,
  "completedAt": "...",
  "lastPositionLessonId": "uuid",
  "completedLessons": 3,
  "totalLessons": 8,
  "progressPercent": 37,
  "completionStatus": "IN_PROGRESS"
}
```

**Errors**

- 400 `VALIDATION_ERROR`
- 403 `NOT_ENROLLED`
- 404 `LESSON_NOT_FOUND`

#### API-23: GET `/api/courses/{courseId}/progress`

**Roles:** Student · **Owner:** Khanh Phat · **Source:** FE list

The calling student's own learning progress in a course. Teachers use API-24 for course-level metrics.

| | |
|---|---|
| Path variables | `courseId` |
| Headers | `Authorization: Bearer <accessToken>` |

**Body:** none

**Response (200), the `data` part**

```json
{
  "courseId": "uuid",
  "userId": "uuid",
  "completionStatus": "IN_PROGRESS",
  "completedLessons": 3,
  "totalLessons": 8,
  "progressPercent": 37,
  "lastPositionLessonId": "uuid",
  "lessons": [
    {
      "lessonId": "uuid",
      "isCompleted": true,
      "completedAt": "..."
    }
  ]
}
```

**Errors**

- 403 `FORBIDDEN`: caller is not a student
- 404 `ENROLMENT_NOT_FOUND`: not enrolled, or the course does not exist

### 4. Assignments & Assessments

#### API-24: GET `/api/metrics/courses`

**Roles:** Teacher, Admin · **Owner:** Khanh Phat · **Source:** FE list

Enrolment and completion rates per course. Teachers see their own courses, Admins see all.

| | |
|---|---|
| Path variables | none |
| Query params | courseId (optional), page, size |
| Headers | `Authorization: Bearer <accessToken>` |

**Body:** none

**Response (200), the `data` part**

```json
{
  "items": [
    {
      "courseId": "uuid",
      "title": "...",
      "enrolledCount": 40,
      "completedCount": 17,
      "completionRate": 0.42
    }
  ],
  "page": 0,
  "size": 20,
  "totalElements": 0,
  "totalPages": 0
}
```

**Errors**

- 403 `FORBIDDEN`
- 404 `COURSE_NOT_FOUND`

#### API-25: POST `/api/lessons/{lessonId}/assignments`

**Roles:** Teacher · **Owner:** Trung Kien · **Source:** FE list

Create a quiz or a file-submission assignment on a lesson. questions are only for QUIZ: each needs at least 2 options and at least 1 correct. `passScore` is only for QUIZ; sending it with FILE_SUBMISSION returns 400 VALIDATION_ERROR. The "time limit" in the frontend list is the deadline; a countdown timer is not in the schema.

| | |
|---|---|
| Path variables | `lessonId` |
| Query params | none |
| Headers | `Authorization: Bearer <accessToken>`; `Content-Type: application/json` |

**Body**

```json
{
  "title": "Quiz 1",
  "type": "QUIZ",
  "instructions": "...",
  "passScore": 5,
  "deadline": "2026-11-01T23:59:00",
  "questions": [
    {
      "content": "...",
      "points": 1,
      "options": [
        {
          "content": "...",
          "isCorrect": true
        }
      ]
    }
  ]
}
```

**Response (201), the `data` part**

```json
{
  "id": "uuid",
  "lessonId": "uuid",
  "title": "...",
  "type": "QUIZ",
  "instructions": "...",
  "passScore": 5,
  "deadline": "...",
  "questionCount": 10
}
```

**Errors**

- 400 `VALIDATION_ERROR`
- 403 `FORBIDDEN`: not the course owner
- 404 `LESSON_NOT_FOUND`

#### API-26: GET `/api/lessons/{lessonId}/assignments`

**Roles:** Student, Teacher, Admin · **Owner:** Trung Kien · **Source:** Added

Assignments of a lesson, for the lesson screen. Enrolled learners, the course owner and admins.

| | |
|---|---|
| Path variables | `lessonId` |
| Query params | none |
| Headers | `Authorization: Bearer <accessToken>` |

**Body:** none

**Response (200), the `data` part**

```json
[
  {
    "id": "uuid",
    "title": "...",
    "type": "QUIZ",
    "deadline": "...",
    "passScore": 5,
    "submitted": true
  }
]
```

`submitted`: for a student, `true` once they have at least one submission (or quiz attempt) for that assignment, otherwise `false`. Always `null` for Teacher/Admin.

**Errors**

- 403 `NOT_ENROLLED`: student not enrolled in the course
- 403 `FORBIDDEN`: teacher who does not own the course
- 404 `LESSON_NOT_FOUND`

#### API-27: GET `/api/assignments/{assignmentId}/questions`

**Roles:** Student · **Owner:** Trung Kien · **Source:** Added

Quiz questions for taking the quiz. The correct answers are never included. Returns a plain list of questions; the quiz title and deadline come from API-26 (the lesson's assignment list).

| | |
|---|---|
| Path variables | `assignmentId` |
| Query params | none |
| Headers | `Authorization: Bearer <accessToken>` |

**Body:** none

**Response (200), the `data` part**

```json
[
  {
    "id": "uuid",
    "content": "...",
    "points": 1,
    "options": [
      {
        "id": "uuid",
        "content": "..."
      }
    ]
  }
]
```

**Errors**

- 400 `ASSIGNMENT_TYPE_MISMATCH`: not a quiz
- 403 `NOT_ENROLLED`
- 404 `ASSIGNMENT_NOT_FOUND`

#### API-28: POST `/api/assignments/{assignmentId}/attempts`

**Roles:** Student · **Owner:** Trung Kien · **Source:** FE list

Submit a quiz and get the score immediately. A question earns its points only if the selected options exactly match the correct ones. Unlimited attempts, each one stored. Refused after the deadline.

| | |
|---|---|
| Path variables | `assignmentId` |
| Query params | none |
| Headers | `Authorization: Bearer <accessToken>`; `Content-Type: application/json` |

**Body**

```json
{
  "answers": [
    {
      "questionId": "uuid",
      "selectedOptionIds": [
        "uuid"
      ]
    }
  ]
}
```

**Response (201), the `data` part**

```json
{
  "attemptId": "uuid",
  "totalScore": 7,
  "maxScore": 10,
  "passed": true,
  "attemptedAt": "..."
}
```

**Errors**

- 400 `DEADLINE_PASSED`
- 400 `VALIDATION_ERROR`: unknown question or option
- 403 `NOT_ENROLLED`
- 404 `ASSIGNMENT_NOT_FOUND`

#### API-29: POST `/api/assignments/{assignmentId}/submissions`

**Roles:** Student · **Owner:** Trung Kien · **Source:** FE list

Upload the file for a file-submission assignment (stored in MinIO). Refused after the deadline. A learner may submit again; every submission is kept.

| | |
|---|---|
| Path variables | `assignmentId` |
| Query params | none |
| Headers | `Authorization: Bearer <accessToken>`; `Content-Type: multipart/form-data` |

**Body:** multipart/form-data with one field: file

**Response (201), the `data` part**

```json
{
  "id": "uuid",
  "fileUrl": "https://...",
  "submittedAt": "..."
}
```

**Errors**

- 400 `DEADLINE_PASSED`
- 400 `INVALID_FILE`
- 400 `ASSIGNMENT_TYPE_MISMATCH`: not a file assignment
- 403 `NOT_ENROLLED`
- 404 `ASSIGNMENT_NOT_FOUND`

#### API-30: GET `/api/assignments/{assignmentId}/submissions`

**Roles:** Teacher · **Owner:** Trung Kien · **Source:** FE list

Submissions of one assignment, for grading. Only the course owner.

| | |
|---|---|
| Path variables | `assignmentId` |
| Query params | graded (true or false), page, size |
| Headers | `Authorization: Bearer <accessToken>` |

**Body:** none

**Response (200), the `data` part**

```json
{
  "items": [
    {
      "id": "uuid",
      "learner": {
        "id": "uuid",
        "fullName": "..."
      },
      "fileUrl": "...",
      "submittedAt": "...",
      "score": null,
      "feedback": null,
      "gradedAt": null
    }
  ],
  "page": 0,
  "size": 20,
  "totalElements": 0,
  "totalPages": 0
}
```

**Errors**

- 403 `FORBIDDEN`
- 404 `ASSIGNMENT_NOT_FOUND`

#### API-31: PUT `/api/submissions/{submissionId}/grade`

**Roles:** Teacher · **Owner:** Trung Kien · **Source:** FE list

Give a score and feedback. Records graded_by and graded_at and sends the learner a notification. Grading again overwrites the earlier grade.

| | |
|---|---|
| Path variables | `submissionId` |
| Query params | none |
| Headers | `Authorization: Bearer <accessToken>`; `Content-Type: application/json` |

**Body**

```json
{
  "score": 8.5,
  "feedback": "Good work"
}
```

**Response (200), the `data` part**

```json
{
  "id": "uuid",
  "score": 8.5,
  "feedback": "Good work",
  "gradedBy": "uuid",
  "gradedAt": "..."
}
```

**Errors**

- 400 `VALIDATION_ERROR`: negative score
- 403 `FORBIDDEN`
- 404 `SUBMISSION_NOT_FOUND`

#### API-32: GET `/api/assignments/{assignmentId}/results`

**Roles:** Student · **Owner:** Trung Kien · **Source:** FE list

The learner's own results and attempt history for one assignment: quiz attempts or file submissions, newest first.

| | |
|---|---|
| Path variables | `assignmentId` |
| Query params | none |
| Headers | `Authorization: Bearer <accessToken>` |

**Body:** none

**Response (200), the `data` part**

```json
{
  "assignmentId": "uuid",
  "type": "QUIZ",
  "passScore": 5,
  "items": [
    {
      "id": "uuid",
      "score": 7,
      "maxScore": 10,
      "submittedAt": "...",
      "fileUrl": null,
      "feedback": null,
      "gradedAt": null
    }
  ]
}
```

Note: maxScore for quizzes; fileUrl, feedback and gradedAt for file submissions

**Errors**

- 403 `NOT_ENROLLED`
- 404 `ASSIGNMENT_NOT_FOUND`

### 5. Interaction & Moderation

#### API-33: GET `/api/lessons/{lessonId}/qna`

**Roles:** Student, Teacher, Admin · **Owner:** Khanh Phat · **Source:** Added

Q&A thread of a lesson: questions, each with its replies. Enrolled learners, the course owner and admins.

| | |
|---|---|
| Path variables | `lessonId` |
| Query params | page, size |
| Headers | `Authorization: Bearer <accessToken>` |

**Body:** none

**Response (200), the `data` part**

```json
{
  "items": [
    {
      "id": "uuid",
      "author": {
        "id": "uuid",
        "fullName": "...",
        "role": "LEARNER"
      },
      "content": "...",
      "createdAt": "...",
      "replies": [
        {
          "id": "uuid",
          "author": {
            "...": "..."
          },
          "content": "...",
          "createdAt": "..."
        }
      ]
    }
  ],
  "page": 0,
  "size": 20,
  "totalElements": 0,
  "totalPages": 0
}
```

**Errors**

- 403 `NOT_ENROLLED`
- 404 `LESSON_NOT_FOUND`

#### API-34: POST `/api/lessons/{lessonId}/qna`

**Roles:** Student, Teacher · **Owner:** Khanh Phat · **Source:** FE list

Post a question or comment on a lesson. Learners must be enrolled; a teacher must own the course.

| | |
|---|---|
| Path variables | `lessonId` |
| Query params | none |
| Headers | `Authorization: Bearer <accessToken>`; `Content-Type: application/json` |

**Body**

```json
{
  "content": "How do I ...?"
}
```

**Response (201), the `data` part**

```json
{
  "id": "uuid",
  "author": {
    "id": "uuid",
    "fullName": "...",
    "role": "LEARNER"
  },
  "content": "...",
  "createdAt": "..."
}
```

**Errors**

- 400 `VALIDATION_ERROR`
- 403 `NOT_ENROLLED`
- 404 `LESSON_NOT_FOUND`

#### API-35: POST `/api/qna/{qnaId}/replies`

**Roles:** Student, Teacher · **Owner:** Khanh Phat · **Source:** FE list

Reply to a question. A reply to a reply attaches to the same question (one level of replies).

| | |
|---|---|
| Path variables | `qnaId` |
| Query params | none |
| Headers | `Authorization: Bearer <accessToken>`; `Content-Type: application/json` |

**Body**

```json
{
  "content": "You can ..."
}
```

**Response (201), the `data` part**

```json
{
  "id": "uuid",
  "author": {
    "id": "uuid",
    "fullName": "...",
    "role": "INSTRUCTOR"
  },
  "content": "...",
  "createdAt": "..."
}
```

**Errors**

- 400 `VALIDATION_ERROR`
- 403 `NOT_ENROLLED`
- 404 `QNA_NOT_FOUND`

#### API-36: POST `/api/reports`

**Roles:** Student, Teacher · **Owner:** Khanh Phat · **Source:** FE list

Report inappropriate content. entityType is QNA or COURSE.

| | |
|---|---|
| Path variables | none |
| Query params | none |
| Headers | `Authorization: Bearer <accessToken>`; `Content-Type: application/json` |

**Body**

```json
{
  "entityType": "QNA",
  "entityId": "uuid",
  "reason": "Spam"
}
```

**Response (201), the `data` part**

```json
{
  "id": "uuid",
  "status": "PENDING",
  "createdAt": "..."
}
```

**Errors**

- 400 `VALIDATION_ERROR`
- 404 `QNA_NOT_FOUND`
- 404 `COURSE_NOT_FOUND`
- 409 `ALREADY_REPORTED`: the caller already has a PENDING report on this entity

#### API-37: GET `/api/reports`

**Roles:** Admin · **Owner:** Khanh Phat · **Source:** Added

Reported content for the admin to handle. Pending reports by default.

| | |
|---|---|
| Path variables | none |
| Query params | status (default PENDING), page, size |
| Headers | `Authorization: Bearer <accessToken>` |

**Body:** none

**Response (200), the `data` part**

```json
{
  "items": [
    {
      "id": "uuid",
      "reporter": {
        "id": "uuid",
        "fullName": "..."
      },
      "entityType": "QNA",
      "entityId": "uuid",
      "reason": "...",
      "status": "PENDING",
      "createdAt": "...",
      "resolvedBy": null,
      "resolvedAt": null
    }
  ],
  "page": 0,
  "size": 20,
  "totalElements": 0,
  "totalPages": 0
}
```

**Errors**

- 403 `FORBIDDEN`

#### API-38: PUT `/api/reports/{reportId}/resolve`

**Roles:** Admin · **Owner:** Khanh Phat · **Source:** FE list

Admin handles a report. DELETE_CONTENT removes the Q&A post (a reported course is hidden). WARN_USER sends the content's author a SYSTEM notification. DISMISS closes it with no action. Every other PENDING report on the same entity is closed with the same status. Always writes an audit row.

| | |
|---|---|
| Path variables | `reportId` |
| Query params | none |
| Headers | `Authorization: Bearer <accessToken>`; `Content-Type: application/json` |

**Body**

```json
{
  "action": "DELETE_CONTENT",
  "note": "Against the rules"
}
```

**Response (200), the `data` part**

```json
{
  "id": "uuid",
  "status": "RESOLVED",
  "resolvedBy": "uuid",
  "resolvedAt": "..."
}
```

**Errors**

- 400 `VALIDATION_ERROR`
- 403 `FORBIDDEN`
- 404 `REPORT_NOT_FOUND`
- 409 `REPORT_ALREADY_RESOLVED`

#### API-39: GET `/api/notifications`

**Roles:** Student (Teacher and Admin later) · **Owner:** Khanh Phat · **Source:** FE list

The logged-in user's notifications, newest first. For an unread badge use unread=true and read totalElements. The system creates them for new content, upcoming deadlines (scheduled job) and assignment results.

| | |
|---|---|
| Path variables | none |
| Query params | unread (true or false), page, size |
| Headers | `Authorization: Bearer <accessToken>` |

**Body:** none

**Response (200), the `data` part**

```json
{
  "items": [
    {
      "id": "uuid",
      "type": "NEW_CONTENT",
      "content": "...",
      "isRead": false,
      "createdAt": "..."
    }
  ],
  "page": 0,
  "size": 20,
  "totalElements": 0,
  "totalPages": 0
}
```

**Errors**

- 401 `UNAUTHORIZED`

#### API-40: PUT `/api/notifications/{notificationId}/read`

**Roles:** Student · **Owner:** Khanh Phat · **Source:** Added

Mark one notification as read.

| | |
|---|---|
| Path variables | `notificationId` |
| Query params | none |
| Headers | `Authorization: Bearer <accessToken>` |

**Body:** none

**Response (200), the `data` part**

```json
{
  "id": "uuid",
  "isRead": true
}
```

**Errors**

- 404 `NOTIFICATION_NOT_FOUND`

#### API-41: PUT `/api/notifications/read-all`

**Roles:** Student · **Owner:** Khanh Phat · **Source:** Added

Mark all of the user's notifications as read.

| | |
|---|---|
| Path variables | none |
| Query params | none |
| Headers | `Authorization: Bearer <accessToken>` |

**Body:** none

**Response (200), the `data` part**

```json
{
  "updated": 5
}
```

**Errors**

- 401 `UNAUTHORIZED`

### 6. Real-Time Classroom (Advanced)

#### API-42: POST `/api/live`

**Roles:** Teacher · **Owner:** Leader · **Source:** FE list

Create a live practice session for a LIVE_PRACTICE lesson, with its breakout rooms. The host is the logged-in teacher. `rooms` is optional: missing or empty gives one empty room named "Main". Each learner in `learnerIds` must be enrolled in the course and may appear in one room only; otherwise 400 `VALIDATION_ERROR` naming the learner. The response is the session only (no rooms); call API-44 for rooms and participants.

| | |
|---|---|
| Path variables | none |
| Query params | none |
| Headers | `Authorization: Bearer <accessToken>`; `Content-Type: application/json` |

**Body**

```json
{
  "lessonId": "uuid",
  "scheduledTime": "2026-11-02T09:00:00",
  "rooms": [
    {
      "name": "Room A",
      "learnerIds": [
        "uuid"
      ]
    }
  ]
}
```

**Response (201), the `data` part**

```json
{
  "id": "uuid",
  "lessonId": "uuid",
  "hostId": "uuid",
  "scheduledTime": "...",
  "status": "SCHEDULED",
  "createdAt": "..."
}
```

**Errors**

- 400 `LESSON_NOT_LIVE_PRACTICE`
- 400 `VALIDATION_ERROR`
- 403 `FORBIDDEN`
- 404 `LESSON_NOT_FOUND`

#### API-43: GET `/api/lessons/{lessonId}/live-sessions`

**Roles:** Student, Teacher · **Owner:** Leader · **Source:** Added

Sessions of a live practice lesson, so the syllabus can launch one.

| | |
|---|---|
| Path variables | `lessonId` |
| Query params | status |
| Headers | `Authorization: Bearer <accessToken>` |

**Body:** none

**Response (200), the `data` part**

```json
[
  {
    "id": "uuid",
    "scheduledTime": "...",
    "status": "SCHEDULED",
    "hostId": "uuid"
  }
]
```

**Errors**

- 403 `NOT_ENROLLED`
- 404 `LESSON_NOT_FOUND`

#### API-44: GET `/api/live-sessions/{sessionId}`

**Roles:** Student, Teacher · **Owner:** Leader · **Source:** FE list

Session status, rooms, the caller's own room and the WebSocket connection details. `myRoomId` is the learner's room; it is `null` for the host teacher, who may use every room. The `websocket` destinations are templates: replace `{roomId}` with a room id from `rooms`. `send.broadcast` is `null` for learners. See [Live classroom message contract (STOMP)](#live-classroom-message-contract-stomp).

| | |
|---|---|
| Path variables | `sessionId` |
| Query params | none |
| Headers | `Authorization: Bearer <accessToken>` |

**Body:** none

**Response (200), the `data` part**

```json
{
  "id": "uuid",
  "lessonId": "uuid",
  "status": "ONGOING",
  "scheduledTime": "...",
  "rooms": [
    {
      "id": "uuid",
      "name": "Room A",
      "participants": [
        {
          "userId": "uuid",
          "fullName": "..."
        }
      ]
    }
  ],
  "myRoomId": "uuid",
  "websocket": {
    "endpoint": "/ws",
    "subscribe": {
      "chat": "/topic/room/{roomId}/chat",
      "notes": "/topic/room/{roomId}/notes",
      "status": "/topic/session/{sessionId}/status",
      "errors": "/user/queue/errors"
    },
    "send": {
      "chat": "/app/room/{roomId}/chat",
      "notes": "/app/room/{roomId}/notes",
      "broadcast": "/app/session/{sessionId}/broadcast"
    }
  }
}
```

**Errors**

- 403 `NOT_IN_SESSION`
- 404 `SESSION_NOT_FOUND`

#### API-45: PATCH `/api/live-sessions/{sessionId}/status`

**Roles:** Teacher · **Owner:** Leader · **Source:** Added

The teacher moves a session SCHEDULED to ONGOING to COMPLETED. Moving to COMPLETED triggers saving the whiteboards.

| | |
|---|---|
| Path variables | `sessionId` |
| Query params | none |
| Headers | `Authorization: Bearer <accessToken>`; `Content-Type: application/json` |

**Body**

```json
{
  "status": "ONGOING"
}
```

**Response (200), the `data` part**

```json
{
  "id": "uuid",
  "status": "ONGOING"
}
```

**Errors**

- 403 `FORBIDDEN`
- 404 `SESSION_NOT_FOUND`
- 409 `INVALID_STATUS_TRANSITION`

#### API-46: POST `/api/live-sessions/{sessionId}/whiteboard/save`

**Roles:** Teacher (or the system) · **Owner:** Leader · **Source:** FE list

Save the final whiteboard and notes of every room after the session ends (also done automatically when the session becomes COMPLETED). During the session the notes live in Redis (one hash per room, key = note id). Saving writes one `whiteboard_notes` row per note and a JSON snapshot of the room's notes to MinIO; its URL becomes `finalWhiteboardUrl`.

| | |
|---|---|
| Path variables | `sessionId` |
| Query params | none |
| Headers | `Authorization: Bearer <accessToken>` |

**Body:** none

**Response (200), the `data` part**

```json
{
  "rooms": [
    {
      "roomId": "uuid",
      "finalWhiteboardUrl": "https://...",
      "noteCount": 12
    }
  ]
}
```

**Errors**

- 403 `FORBIDDEN`
- 404 `SESSION_NOT_FOUND`
- 409 `SESSION_NOT_COMPLETED`

#### API-47: POST `/api/live-sessions/{sessionId}/feedbacks`

**Roles:** Student · **Owner:** Leader · **Source:** Added

A learner who took part leaves feedback for the session's instructor (rating 1 to 5 assumed). The direction may change if instructors will evaluate teamwork instead.

| | |
|---|---|
| Path variables | `sessionId` |
| Query params | none |
| Headers | `Authorization: Bearer <accessToken>`; `Content-Type: application/json` |

**Body**

```json
{
  "rating": 5,
  "comment": "Very useful"
}
```

**Response (201), the `data` part**

```json
{
  "id": "uuid",
  "rating": 5,
  "comment": "Very useful",
  "createdAt": "..."
}
```

**Errors**

- 400 `VALIDATION_ERROR`
- 403 `NOT_IN_SESSION`
- 404 `SESSION_NOT_FOUND`
- 409 `SESSION_NOT_COMPLETED`
- 409 `FEEDBACK_ALREADY_SUBMITTED`

`rating` is required, 1 to 5; `comment` is optional, at most 1000 characters. One feedback per learner per session; it is about the session's host.

#### API-48: GET `/api/live-sessions/{sessionId}/history`

**Roles:** Student, Teacher · **Owner:** Leader · **Source:** FE list

After the session: the whiteboard and notes of each room, the saved chat, and the feedback. Students see their own room and their own feedback; teachers see everything.

| | |
|---|---|
| Path variables | `sessionId` |
| Query params | none |
| Headers | `Authorization: Bearer <accessToken>` |

**Body:** none

**Response (200), the `data` part**

```json
{
  "session": {
    "id": "uuid",
    "lessonId": "uuid",
    "status": "COMPLETED",
    "scheduledTime": "..."
  },
  "rooms": [
    {
      "id": "uuid",
      "name": "Room A",
      "finalWhiteboardUrl": "...",
      "notes": [
        {
          "id": "uuid",
          "content": "...",
          "posX": 10.5,
          "posY": 20.0,
          "color": "yellow",
          "createdBy": "uuid"
        }
      ],
      "messages": [
        {
          "senderId": "uuid",
          "content": "...",
          "isBroadcast": false,
          "sentAt": "..."
        }
      ]
    }
  ],
  "feedbacks": [
    {
      "learnerId": "uuid",
      "rating": 5,
      "comment": "..."
    }
  ]
}
```

**Errors**

- 403 `NOT_IN_SESSION`
- 404 `SESSION_NOT_FOUND`

#### API-50: GET `/api/live-sessions/{sessionId}/rooms/{roomId}/state`

**Roles:** Student, Teacher · **Owner:** Leader · **Source:** Added

The current state of one room: the board as it is now and the chat so far. Call it when the live page opens, after a refresh and after a reconnect, because the STOMP topics only carry events sent after you subscribe. Works in any status. While the board is live the notes come from Redis; once the room's board has been saved (COMPLETED or API-46) they come from the database. Allowed: the host, or a participant of that room.

| | |
|---|---|
| Path variables | `sessionId`, `roomId` |
| Query params | none |
| Headers | `Authorization: Bearer <accessToken>` |

**Body:** none

**Response (200), the `data` part**

```json
{
  "roomId": "uuid",
  "status": "ONGOING",
  "notes": [
    { "id": "uuid", "content": "...", "posX": 10.5, "posY": 20.0, "color": "yellow", "createdBy": "uuid" }
  ],
  "messages": [
    { "id": "uuid", "roomId": "uuid", "senderId": "uuid", "senderName": "...", "content": "...", "isBroadcast": false, "sentAt": "..." }
  ]
}
```

Order on page load or reconnect: CONNECT, subscribe to the room chat and notes topics (buffer incoming events), call this endpoint and draw from it, then apply the buffered events (skip chat ids already shown; a note event replaces the note with the same id).

**Errors**

- 401 `UNAUTHORIZED`
- 403 `NOT_IN_ROOM`
- 404 `SESSION_NOT_FOUND`, `ROOM_NOT_FOUND` (also when the room is not in this session)

#### API-51: GET `/api/courses/{courseId}/learners`

**Roles:** Teacher, Admin · **Owner:** Leader · **Source:** Added

The learners enrolled in a course, sorted by name. The live-session form uses it to fill breakout groups (API-42 takes learner IDs), so the instructor never has to look IDs up. Allowed: the course's instructor, or an admin. Not paged.

**Response `200`:**
```json
{
  "success": true,
  "message": "Learners retrieved",
  "data": [
    {
      "learnerId": "780bb2e0-9875-4505-a7c2-2a5c5193064a",
      "fullName": "Learner A",
      "email": "a@class2life.com",
      "completionStatus": "IN_PROGRESS",
      "enrolledAt": "2026-12-13T20:29:43.000000"
    }
  ]
}
```

**Errors:**
- 401 `UNAUTHORIZED`
- 403 `FORBIDDEN` (a learner, or an instructor who does not own the course)
- 404 `COURSE_NOT_FOUND`

### Live classroom message contract (STOMP)

**Owner:** Leader · **Status:** decided 2026-12-04, written 2026-12-05 (open items 4 and 7)

#### Connecting

| | |
|---|---|
| Protocol | STOMP 1.2 over a plain WebSocket (no SockJS) |
| Endpoint | `ws://<host>:8080/ws` |
| CONNECT header | `Authorization: Bearer <accessToken>` (a STOMP header on the CONNECT frame, not an HTTP header) |
| Destinations the client sends to | start with `/app` |
| Destinations the client subscribes to | start with `/topic`, plus `/user/queue/errors` |

A missing, invalid or expired token on CONNECT gets a STOMP `ERROR` frame and the server closes the connection. The frontend refreshes the token (API-03) and connects again.

#### Who may do what

| Action | Learner | Host teacher |
|---|---|---|
| SUBSCRIBE `/topic/room/{roomId}/...` | own room only | every room of the session |
| SEND `/app/room/{roomId}/...` | own room only | every room of the session |
| SEND `/app/session/{sessionId}/broadcast` | no | yes |
| SUBSCRIBE `/topic/session/{sessionId}/status` | if in the session | yes |

Anyone else (another learner, another teacher, an admin) is rejected. A SUBSCRIBE or SEND that breaks these rules gets an `ERROR` frame (`NOT_IN_SESSION` or `NOT_IN_ROOM`) and the server closes the connection, because it means a broken or tampered client.

SEND works only while the session is `ONGOING`. SUBSCRIBE also works while it is `SCHEDULED`, so clients can wait for the start.

#### Destinations

| Direction | Destination | Body | Who receives it |
|---|---|---|---|
| send | `/app/room/{roomId}/chat` | Chat message in | everyone on `/topic/room/{roomId}/chat` |
| send | `/app/session/{sessionId}/broadcast` | Chat message in | everyone on every room's `/topic/room/{roomId}/chat`, with `isBroadcast: true` |
| send | `/app/room/{roomId}/notes` | Note event in | everyone on `/topic/room/{roomId}/notes`, the sender included |
| subscribe | `/topic/room/{roomId}/chat` | Chat message out | |
| subscribe | `/topic/room/{roomId}/notes` | Note event out | |
| subscribe | `/topic/session/{sessionId}/status` | Status event | sent by the server when API-45 changes the status |
| subscribe | `/user/queue/errors` | Error | only the client whose SEND failed |

#### Chat message in (send)

```json
{
  "content": "Hello room"
}
```

`content`: required, not blank, at most 1000 characters (proposed).

#### Chat message out (topic)

The server saves every message (API-48 returns them) before it sends it on.

```json
{
  "id": "uuid",
  "roomId": "uuid",
  "senderId": "uuid",
  "senderName": "Nguyen Van A",
  "content": "Hello room",
  "isBroadcast": false,
  "sentAt": "2026-12-05T09:15:00"
}
```

A broadcast is saved and sent once per room, so each room's history has it; `roomId` is the room it was delivered to.

#### Note event in (send)

Each event carries the whole note, not a diff. The client creates the note `id` (a UUID), so it can match the echo to the note it already drew.

```json
{
  "action": "CREATE",
  "note": {
    "id": "uuid",
    "content": "Idea 1",
    "posX": 10.5,
    "posY": 20.0,
    "color": "yellow"
  }
}
```

| action | Meaning | Rules |
|---|---|---|
| `CREATE` | add a note | `id` must not exist in the room yet; `content` at most 500 characters (proposed) |
| `UPDATE` | replace a note (text, position or colour) | `id` must exist in the room; send every field |
| `DELETE` | remove a note | only `note.id` is needed |

Any member of the room may update or delete any note in it.

#### Note event out (topic)

The server sets `createdBy` (kept from the first CREATE) and `by` (who sent this event) from the token, never from the body.

```json
{
  "action": "UPDATE",
  "note": {
    "id": "uuid",
    "content": "Idea 1",
    "posX": 42.0,
    "posY": 20.0,
    "color": "yellow",
    "createdBy": "uuid"
  },
  "by": "uuid"
}
```

For `DELETE`, `note` holds only `id`.

#### Status event (topic)

```json
{
  "sessionId": "uuid",
  "status": "COMPLETED"
}
```

On `COMPLETED` clients stop sending and close the board. The server saves the whiteboards (as in API-46).

#### Error (user queue)

A SEND that is allowed but invalid (validation, session not ONGOING, unknown note) is not delivered to the topic. Only the sender gets:

```json
{
  "errorCode": "VALIDATION_ERROR",
  "message": "content must not be blank",
  "destination": "/app/room/{roomId}/chat"
}
```

Codes: `VALIDATION_ERROR`, `SESSION_NOT_ONGOING`, `NOTE_NOT_FOUND`, `NOTE_ALREADY_EXISTS`.

#### Limits

- Topics are not replayed: a client only receives events sent after it subscribes. A client that joins late, refreshes or reconnects loads the current board and chat from API-50, then applies live events on top.
- The old destinations `/app/session/{sessionId}/chat` and `/topic/session/{sessionId}/chat` are replaced by the room destinations above.

## Error codes

| errorCode | HTTP | Meaning |
|---|---|---|
| `VALIDATION_ERROR` | 400 | A field is missing or invalid; the message names the fields. |
| `INVALID_SORT_FIELD` | 400 | The `sort` parameter names a field that cannot be sorted on. |
| `UNAUTHORIZED` | 401 | No token, or an invalid token. |
| `TOKEN_EXPIRED` | 401 | The access token expired. The frontend refreshes it and retries. |
| `FORBIDDEN` | 403 | The role is not allowed, or the caller does not own the resource. |
| `INTERNAL_ERROR` | 500 | Unexpected server error. |
| `INVALID_CREDENTIALS` | 401 | Wrong email or password. |
| `ACCOUNT_SUSPENDED` | 403 | The account is suspended. |
| `EMAIL_ALREADY_EXISTS` | 409 | Another account already uses this email. |
| `INVALID_REFRESH_TOKEN` | 401 | The refresh token is unknown, expired or revoked. |
| `INVALID_RESET_TOKEN` | 400 | The password reset token is unknown, expired or already used. |
| `USER_NOT_FOUND` | 404 | No such user. |
| `COURSE_NOT_FOUND` | 404 | No such course, or the caller may not see it. |
| `LESSON_NOT_FOUND` | 404 | No such lesson. |
| `ENROLMENT_NOT_FOUND` | 404 | The learner is not enrolled in this course. |
| `ASSIGNMENT_NOT_FOUND` | 404 | No such assignment. |
| `SUBMISSION_NOT_FOUND` | 404 | No such submission. |
| `QNA_NOT_FOUND` | 404 | No such question or reply. |
| `REPORT_NOT_FOUND` | 404 | No such report. |
| `NOTIFICATION_NOT_FOUND` | 404 | No such notification. |
| `SESSION_NOT_FOUND` | 404 | No such live session. |
| `LESSON_IN_USE` | 409 | The lesson has progress, assignments or live sessions, so it cannot be deleted. |
| `COURSE_HAS_ENROLMENTS` | 409 | A course with enrolments cannot be deleted; hide it instead. |
| `INVALID_FILE` | 400 | The uploaded file is empty, the wrong type or too large. |
| `COURSE_NOT_PUBLISHED` | 400 | The course is not PUBLISHED, so nobody can enrol. |
| `ALREADY_ENROLLED` | 409 | The learner is already enrolled in this course. |
| `NOT_ENROLLED` | 403 | The learner is not enrolled in the course this resource belongs to. |
| `DEADLINE_PASSED` | 400 | The assignment deadline has passed. |
| `ASSIGNMENT_TYPE_MISMATCH` | 400 | The action does not fit the assignment type (for example a file sent to a quiz). |
| `REPORT_ALREADY_RESOLVED` | 409 | The report was already handled. |
| `LESSON_NOT_LIVE_PRACTICE` | 400 | A live session needs a lesson of type LIVE_PRACTICE. |
| `NOT_IN_SESSION` | 403 | The caller is not a participant or the host of this session. |
| `INVALID_STATUS_TRANSITION` | 409 | The session status cannot move that way (SCHEDULED to ONGOING to COMPLETED only). |
| `SESSION_NOT_COMPLETED` | 409 | The action needs the session to be COMPLETED first. |
| `NOT_IN_ROOM` | WebSocket only | The learner is in the session but not in this room. Sent in a STOMP `ERROR` frame. |
| `SESSION_NOT_ONGOING` | WebSocket only | Messages and notes can be sent only while the session is ONGOING. |
| `NOTE_NOT_FOUND` | WebSocket only | UPDATE or DELETE of a note id that is not on the room's board. |
| `NOTE_ALREADY_EXISTS` | WebSocket only | CREATE with a note id that is already on the room's board. |
| `FEEDBACK_ALREADY_SUBMITTED` | 409 | The learner already left feedback for this session. |

## Open items

| # | Item to confirm | Affects | Decided by |
|---|---|---|---|
| 1 | Endpoints marked Added are not in the frontend dev's list or the guide. The frontend dev confirms the UI needs them (see the Summary section for the count). | See Source | Leader and frontend dev |
| 2 | notification_type has no value for an assignment result. Grading and the notifications list need one (for example ASSIGNMENT_RESULT). Needs a new migration. | API-31, API-39 | Leader |
| 3 | A quiz countdown timer is not in the schema (assignments only has a deadline). Add time_limit_minutes only if the frontend wants a timer. | API-25, API-28 | Leader and frontend dev |
| 4 | DECIDED 2026-12-04: live state in Redis (hash per room), saved to `whiteboard_notes` plus a JSON snapshot in MinIO on API-46 or when the session becomes COMPLETED. | API-46, API-48 | Leader |
| 5 | DECIDED 2026-12-12: learner-to-instructor feedback, as the session_feedbacks table already models it; no migration. | API-47, API-48 | Leader |
| 6 | Uploaded file links: public URLs or pre-signed URLs from MinIO. | API-18, API-29, API-17 | Trung Kien and Leader |
| 7 | DECIDED 2026-12-04: STOMP. Contract in the Live classroom message contract section. | API-44 | Leader |
| 8 | Refresh token rotation: the refresh endpoint currently returns only a new access token. | API-03 | Khanh Phat and Leader |
| 9 | The AuditService and NotificationService method signatures are still pending. Several endpoints write audit rows or send notifications through them. | API-10, 14, 15, 31, 38 | Leader and Khanh Phat |
| 10 | Reporting a lesson is not supported (entityType is QNA or COURSE only, following the frontend list). The schema note still says LESSON, QNA. | API-36, API-38 | Khanh Phat |
| 11 | Default page size 20, maximum 100, password minimum 8 characters, and Vietnam time for dates are proposals. | Conventions | Leader |