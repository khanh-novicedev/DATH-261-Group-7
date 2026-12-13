<#
  Class2Life backend regression test (REST only, local Docker stack).
  Covers the fixes of 2026-12-13 (course ownership/visibility, LESSON_IN_USE, API-42 rooms,
  createdAt in create responses) plus extra edge cases not in test-plan.md.

  Run from the repo root, with the stack up (docker compose up -d --build):
    powershell -ExecutionPolicy Bypass -File .\backend-regression-test.ps1

  It creates its own users, courses and sessions (unique names per run), so it can be run
  again without resetting the database. Seed passwords are parameters (local test values).
#>
param(
    [string]$Base = "http://127.0.0.1:8080",
    [string]$AdminEmail = "admin@class2life.com",
    [string]$AdminPassword = "admin123",
    [string]$InstructorEmail = "instructor@class2life.com",
    [string]$InstructorPassword = "instructor123"
)

$ErrorActionPreference = "Stop"
$script:Results = New-Object System.Collections.ArrayList
$Run = Get-Date -Format "MMddHHmmss"

# ---------- helpers ----------

# Sends one request. $Body: hashtable (sent as JSON), string (sent raw), or $null.
function Invoke-Api {
    param([string]$Method, [string]$Path, [string]$Token, $Body)
    $headers = @{}
    if ($Token) { $headers["Authorization"] = "Bearer $Token" }
    $params = @{ Uri = "$Base$Path"; Method = $Method; Headers = $headers; UseBasicParsing = $true;
                 ContentType = "application/json; charset=utf-8" }
    if ($null -ne $Body) {
        if ($Body -is [string]) { $json = $Body } else { $json = $Body | ConvertTo-Json -Depth 10 }
        $params["Body"] = [System.Text.Encoding]::UTF8.GetBytes($json)
    }
    try {
        $r = Invoke-WebRequest @params
        $j = $null
        if ($r.Content) { try { $j = $r.Content | ConvertFrom-Json } catch { } }
        return [pscustomobject]@{ Status = [int]$r.StatusCode; Json = $j }
    } catch {
        $resp = $_.Exception.Response
        if (-not $resp) { throw }
        $reader = New-Object System.IO.StreamReader($resp.GetResponseStream())
        $text = $reader.ReadToEnd()
        $j = $null
        try { $j = $text | ConvertFrom-Json } catch { }
        return [pscustomobject]@{ Status = [int]$resp.StatusCode; Json = $j }
    }
}

# Records PASS/FAIL. $Expected: one status code, or "2xx". $Code: expected errorCode (optional).
function Test-Status {
    param([string]$Id, [string]$Name, $Res, $Expected, [string]$Code)
    $ok = $false
    if ($Expected -eq "2xx") { $ok = ($Res.Status -ge 200 -and $Res.Status -lt 300) }
    else { $ok = ($Res.Status -eq [int]$Expected) }
    $actualCode = $null
    if ($Res.Json -and $Res.Json.PSObject.Properties["errorCode"]) { $actualCode = $Res.Json.errorCode }
    if ($ok -and $Code) { $ok = ($actualCode -eq $Code) }
    $detail = "got $($Res.Status) $actualCode"
    if (-not $ok -and $Res.Json -and $Res.Json.PSObject.Properties["message"]) { $detail += " - $($Res.Json.message)" }
    Add-Result $Id $Name $ok "expected $Expected $Code; $detail"
}

function Test-True {
    param([string]$Id, [string]$Name, [bool]$Condition, [string]$Detail)
    Add-Result $Id $Name $Condition $Detail
}

function Add-Result {
    param([string]$Id, [string]$Name, [bool]$Ok, [string]$Detail)
    if ($Ok) { $label = "PASS" } else { $label = "FAIL" }
    [void]$script:Results.Add([pscustomobject]@{ Id = $Id; Result = $label; Test = $Name; Detail = $Detail })
    if ($Ok) { Write-Host ("[PASS] {0} {1}" -f $Id, $Name) -ForegroundColor Green }
    else { Write-Host ("[FAIL] {0} {1}  ({2})" -f $Id, $Name, $Detail) -ForegroundColor Red }
}

function Get-Token {
    param([string]$Email, [string]$Password)
    $r = Invoke-Api POST "/api/auth/login" $null @{ email = $Email; password = $Password }
    if ($r.Status -ne 200) { throw "Login failed for $Email (status $($r.Status))" }
    return $r.Json.data.accessToken
}

# Registers a new user and returns @{ Id; Token }
function New-TestUser {
    param([string]$Label, [string]$Role)
    $email = "rt-$Label-$Run@test.local"
    $password = "Test-$Run-pw"
    $r = Invoke-Api POST "/api/auth/register" $null @{ fullName = "RT $Label $Run"; email = $email; password = $password; role = $Role }
    if ($r.Status -ne 201) { throw "Register failed for $email (status $($r.Status))" }
    return @{ Id = $r.Json.data.id; Token = (Get-Token $email $password) }
}

function New-Course {
    param([string]$Token, [string]$Title, $Lessons)
    return Invoke-Api POST "/api/courses" $Token @{ title = $Title; description = "Regression test"; category = "Testing"; lessons = $Lessons }
}

function Find-Lesson { param($Course, [string]$Title) return @($Course.lessons | Where-Object { $_.title -eq $Title })[0] }

# ---------- 0. setup ----------
Write-Host "`n== 0. Setup (run $Run) ==" -ForegroundColor Cyan
$T_ADMIN = Get-Token $AdminEmail $AdminPassword
$T_INSTR = Get-Token $InstructorEmail $InstructorPassword
$InstrB = New-TestUser "instructorB" "INSTRUCTOR"
$LearnerB = New-TestUser "learnerB" "LEARNER"     # never enrolled
$LearnerC = New-TestUser "learnerC" "LEARNER"     # enrolled, placed in a room
$T_INSTR_B = $InstrB.Token; $T_LB = $LearnerB.Token; $T_LC = $LearnerC.Token
Write-Host "Users ready."

# ---------- 1. course create, visibility, ownership ----------
Write-Host "`n== 1. Courses ==" -ForegroundColor Cyan
$lessons = @(
    @{ sequenceNumber = 1; title = "L1 text"; type = "TEXT"; contentUrl = "http://example.test/l1.pdf" },
    @{ sequenceNumber = 2; title = "L2 live"; type = "LIVE_PRACTICE"; contentUrl = $null },
    @{ sequenceNumber = 3; title = "L3 text"; type = "TEXT"; contentUrl = "http://example.test/l3.pdf" }
)
$r = New-Course $T_INSTR "RT Course $Run" $lessons
Test-Status "C01" "Create course" $r "2xx"
$course = $r.Json.data
$CID = $course.id
Test-True "C02" "Create response has instructorId" ([bool]$course.instructorId) "instructorId=$($course.instructorId)"
Test-True "C03" "Create response has createdAt" ([bool]$course.createdAt) "createdAt=$($course.createdAt)"
$L1 = Find-Lesson $course "L1 text"; $L2 = Find-Lesson $course "L2 live"; $L3 = Find-Lesson $course "L3 text"

Test-Status "C04" "Learner GET DRAFT course -> 404" (Invoke-Api GET "/api/courses/$CID" $T_LB) 404 "COURSE_NOT_FOUND"
$r = Invoke-Api GET "/api/courses/$CID" $T_INSTR
Test-True "C05" "Owner sees contentUrl" ([bool](Find-Lesson $r.Json.data "L1 text").contentUrl) "status $($r.Status)"
$r = Invoke-Api GET "/api/courses/$CID" $T_ADMIN
Test-True "C06" "Admin sees contentUrl" ([bool](Find-Lesson $r.Json.data "L1 text").contentUrl) "status $($r.Status)"
$r = Invoke-Api GET "/api/courses/$CID" $T_INSTR_B
Test-True "C07" "Other instructor gets limited view (no contentUrl)" ($r.Status -eq 200 -and -not (Find-Lesson $r.Json.data "L1 text").contentUrl) "status $($r.Status)"

$update = @{ title = "Hijacked $Run"; description = "x"; category = "x"; lessons = @() }
Test-Status "C08" "Learner PUT course -> 403" (Invoke-Api PUT "/api/courses/$CID" $T_LB $update) 403
Test-Status "C09" "Other instructor PUT course -> 403" (Invoke-Api PUT "/api/courses/$CID" $T_INSTR_B $update) 403 "FORBIDDEN"
Test-Status "C10" "Admin PUT course -> 403 (owner only)" (Invoke-Api PUT "/api/courses/$CID" $T_ADMIN $update) 403
Test-Status "C11" "Other instructor PATCH status -> 403" (Invoke-Api PATCH "/api/courses/$CID/status" $T_INSTR_B @{ status = "HIDDEN" }) 403 "FORBIDDEN"
Test-Status "C12" "Other instructor DELETE -> 403" (Invoke-Api DELETE "/api/courses/$CID" $T_INSTR_B) 403 "FORBIDDEN"
$r = Invoke-Api GET "/api/courses/$CID" $T_INSTR
Test-True "C13" "Title unchanged after the refused edits" ($r.Json.data.title -eq "RT Course $Run") "title=$($r.Json.data.title)"

Test-Status "C14" "Owner publishes" (Invoke-Api PATCH "/api/courses/$CID/status" $T_INSTR @{ status = "PUBLISHED" }) 200
$r = Invoke-Api GET "/api/courses/$CID" $T_LB
Test-True "C15" "Not-enrolled learner: 200 but no contentUrl" ($r.Status -eq 200 -and -not (Find-Lesson $r.Json.data "L1 text").contentUrl) "status $($r.Status)"
Test-Status "C16" "Learner C enrols" (Invoke-Api POST "/api/courses/$CID/enrolment" $T_LC) "2xx"
$r = Invoke-Api GET "/api/courses/$CID" $T_LC
Test-True "C17" "Enrolled learner sees contentUrl" ([bool](Find-Lesson $r.Json.data "L1 text").contentUrl) "status $($r.Status)"
$r = Invoke-Api GET "/api/courses?keyword=RT%20Course%20$Run" $T_LB
$item = @($r.Json.data.items | Where-Object { $_.id -eq $CID })[0]
Test-True "C18" "Catalogue item has instructorId" ($item -and [bool]$item.instructorId) "found=$([bool]$item)"

$fake = [guid]::NewGuid().ToString()
Test-Status "C19" "GET unknown course -> 404" (Invoke-Api GET "/api/courses/$fake" $T_INSTR) 404 "COURSE_NOT_FOUND"
Test-Status "C20" "PUT unknown course -> 404" (Invoke-Api PUT "/api/courses/$fake" $T_INSTR $update) 404 "COURSE_NOT_FOUND"
Test-Status "C21" "PATCH unknown course -> 404" (Invoke-Api PATCH "/api/courses/$fake/status" $T_INSTR @{ status = "HIDDEN" }) 404 "COURSE_NOT_FOUND"
Test-Status "C22" "DELETE unknown course -> 404" (Invoke-Api DELETE "/api/courses/$fake" $T_INSTR) 404 "COURSE_NOT_FOUND"

Test-Status "C23" "Admin hides the course" (Invoke-Api PATCH "/api/courses/$CID/status" $T_ADMIN @{ status = "HIDDEN" }) 200
$r = Invoke-Api GET "/api/audit-logs?action=CHANGE_COURSE_STATUS&size=50" $T_ADMIN
$logged = @($r.Json.data.items | Where-Object { $_.entityId -eq $CID }).Count -gt 0
Test-True "C24" "Admin status change is in the audit log" $logged "status $($r.Status)"
Test-Status "C25" "Learner GET HIDDEN course -> 404" (Invoke-Api GET "/api/courses/$CID" $T_LC) 404 "COURSE_NOT_FOUND"
Test-Status "C26" "Owner re-publishes" (Invoke-Api PATCH "/api/courses/$CID/status" $T_INSTR @{ status = "PUBLISHED" }) 200
Test-Status "C27" "Invalid status value -> 400" (Invoke-Api PATCH "/api/courses/$CID/status" $T_INSTR @{ status = "ARCHIVED" }) 400

# ---------- 2. lessons in use ----------
Write-Host "`n== 2. Lessons in use ==" -ForegroundColor Cyan
$r = Invoke-Api POST "/api/lessons/$($L3.id)/assignments" $T_INSTR @{ title = "RT file task"; type = "FILE_SUBMISSION"; instructions = "Upload" }
Test-Status "A01" "Create assignment on L3" $r "2xx"
if ($r.Json -and $r.Json.data -and $r.Json.data.PSObject.Properties["createdAt"]) {
    Test-True "A02" "Assignment response has createdAt" ([bool]$r.Json.data.createdAt) "createdAt=$($r.Json.data.createdAt)"
}
$keep = @(
    @{ id = $L1.id; sequenceNumber = 1; title = "L1 text"; type = "TEXT"; contentUrl = "http://example.test/l1.pdf" },
    @{ id = $L2.id; sequenceNumber = 2; title = "L2 live"; type = "LIVE_PRACTICE"; contentUrl = $null }
)
Test-Status "A03" "Owner removes L3 (has assignment) -> 409" (Invoke-Api PUT "/api/courses/$CID" $T_INSTR @{ title = "RT Course $Run"; description = "x"; category = "Testing"; lessons = $keep }) 409 "LESSON_IN_USE"
Test-Status "A04" "Delete course with enrolments -> 409" (Invoke-Api DELETE "/api/courses/$CID" $T_INSTR) 409 "COURSE_HAS_ENROLMENTS"

$r = New-Course $T_INSTR "RT Busy $Run" @(@{ sequenceNumber = 1; title = "B1"; type = "TEXT"; contentUrl = $null })
$busy = $r.Json.data
[void](Invoke-Api POST "/api/lessons/$($busy.lessons[0].id)/assignments" $T_INSTR @{ title = "RT busy task"; type = "FILE_SUBMISSION"; instructions = "x" })
Test-Status "A05" "Delete course with an assignment (no enrolments) -> 409" (Invoke-Api DELETE "/api/courses/$($busy.id)" $T_INSTR) 409 "LESSON_IN_USE"

$r = New-Course $T_INSTR "RT Empty $Run" @(@{ sequenceNumber = 1; title = "E1"; type = "TEXT"; contentUrl = $null })
$empty = $r.Json.data
Test-Status "A06" "Delete unused course -> 200" (Invoke-Api DELETE "/api/courses/$($empty.id)" $T_INSTR) 200
Test-Status "A07" "Deleted course is gone -> 404" (Invoke-Api GET "/api/courses/$($empty.id)" $T_INSTR) 404 "COURSE_NOT_FOUND"

# ---------- 3. live sessions with rooms (API-42) ----------
Write-Host "`n== 3. Live sessions ==" -ForegroundColor Cyan
$when = (Get-Date).AddDays(1).ToString("yyyy-MM-ddTHH:mm:ss")
$r = Invoke-Api POST "/api/live" $T_INSTR @{ lessonId = $L2.id; scheduledTime = $when;
        rooms = @(@{ name = "Group 1"; learnerIds = @($LearnerC.Id) }, @{ name = "Group 2"; learnerIds = @() }) }
Test-Status "L01" "Create session with 2 rooms" $r "2xx"
$SID = $r.Json.data.id
Test-True "L02" "Session response has createdAt" ([bool]$r.Json.data.createdAt) "createdAt=$($r.Json.data.createdAt)"

$r = Invoke-Api GET "/api/live-sessions/$SID" $T_INSTR
$rooms = @($r.Json.data.rooms)
Test-True "L03" "Host sees 2 rooms" ($rooms.Count -eq 2) "rooms=$($rooms.Count)"
$group1 = @($rooms | Where-Object { $_.name -eq "Group 1" })[0]
$r = Invoke-Api GET "/api/live-sessions/$SID" $T_LC
Test-True "L04" "Learner C's myRoomId = Group 1" ($r.Status -eq 200 -and $r.Json.data.myRoomId -eq $group1.id) "status $($r.Status) myRoomId=$($r.Json.data.myRoomId)"
Test-Status "L05" "Learner B (not in session) -> 403" (Invoke-Api GET "/api/live-sessions/$SID" $T_LB) 403 "NOT_IN_SESSION"

Test-Status "L06" "Room with a not-enrolled learner -> 400" (Invoke-Api POST "/api/live" $T_INSTR @{ lessonId = $L2.id; scheduledTime = $when; rooms = @(@{ name = "G"; learnerIds = @($LearnerB.Id) }) }) 400 "VALIDATION_ERROR"
Test-Status "L07" "Same learner in two rooms -> 400" (Invoke-Api POST "/api/live" $T_INSTR @{ lessonId = $L2.id; scheduledTime = $when; rooms = @(@{ name = "A"; learnerIds = @($LearnerC.Id) }, @{ name = "B"; learnerIds = @($LearnerC.Id) }) }) 400 "VALIDATION_ERROR"
Test-Status "L08" "Blank room name -> 400" (Invoke-Api POST "/api/live" $T_INSTR @{ lessonId = $L2.id; scheduledTime = $when; rooms = @(@{ name = " "; learnerIds = @() }) }) 400 "VALIDATION_ERROR"
Test-Status "L09" "Unknown learner id -> 400" (Invoke-Api POST "/api/live" $T_INSTR @{ lessonId = $L2.id; scheduledTime = $when; rooms = @(@{ name = "G"; learnerIds = @([guid]::NewGuid().ToString()) }) }) 400 "VALIDATION_ERROR"

$r = Invoke-Api POST "/api/live" $T_INSTR @{ lessonId = $L2.id; scheduledTime = $when }
Test-Status "L10" "Create session without rooms" $r "2xx"
$r2 = Invoke-Api GET "/api/live-sessions/$($r.Json.data.id)" $T_INSTR
$mainOnly = @($r2.Json.data.rooms)
Test-True "L11" "No rooms sent -> one room named Main" ($mainOnly.Count -eq 1 -and $mainOnly[0].name -eq "Main") "rooms=$($mainOnly.Count)"

Test-Status "L12" "Session on a TEXT lesson -> 400" (Invoke-Api POST "/api/live" $T_INSTR @{ lessonId = $L1.id; scheduledTime = $when }) 400 "LESSON_NOT_LIVE_PRACTICE"
Test-Status "L13" "Other instructor creates session on my lesson -> 403" (Invoke-Api POST "/api/live" $T_INSTR_B @{ lessonId = $L2.id; scheduledTime = $when }) 403
Test-Status "L14" "Learner creates a session -> 403" (Invoke-Api POST "/api/live" $T_LC @{ lessonId = $L2.id; scheduledTime = $when }) 403

Test-Status "L15" "SCHEDULED -> COMPLETED (skip) -> 409" (Invoke-Api PATCH "/api/live-sessions/$SID/status" $T_INSTR @{ status = "COMPLETED" }) 409 "INVALID_STATUS_TRANSITION"
Test-Status "L16" "Learner changes status -> 403" (Invoke-Api PATCH "/api/live-sessions/$SID/status" $T_LC @{ status = "ONGOING" }) 403
Test-Status "L17" "Feedback before COMPLETED -> 409" (Invoke-Api POST "/api/live-sessions/$SID/feedbacks" $T_LC @{ rating = 5; comment = "early" }) 409
Test-Status "L18" "Host starts session" (Invoke-Api PATCH "/api/live-sessions/$SID/status" $T_INSTR @{ status = "ONGOING" }) 200
Test-Status "L19" "ONGOING -> SCHEDULED (back) -> 409" (Invoke-Api PATCH "/api/live-sessions/$SID/status" $T_INSTR @{ status = "SCHEDULED" }) 409 "INVALID_STATUS_TRANSITION"
Test-Status "L20" "Host ends session" (Invoke-Api PATCH "/api/live-sessions/$SID/status" $T_INSTR @{ status = "COMPLETED" }) 200

Test-Status "L21" "Feedback rating 6 -> 400" (Invoke-Api POST "/api/live-sessions/$SID/feedbacks" $T_LC @{ rating = 6; comment = "x" }) 400
Test-Status "L22" "Feedback rating 0 -> 400" (Invoke-Api POST "/api/live-sessions/$SID/feedbacks" $T_LC @{ rating = 0; comment = "x" }) 400
Test-Status "L23" "Learner C gives feedback" (Invoke-Api POST "/api/live-sessions/$SID/feedbacks" $T_LC @{ rating = 5; comment = "Good" }) 201
Test-Status "L24" "Feedback twice -> 409" (Invoke-Api POST "/api/live-sessions/$SID/feedbacks" $T_LC @{ rating = 4; comment = "again" }) 409 "FEEDBACK_ALREADY_SUBMITTED"
Test-Status "L25" "Learner B feedback (not in session) -> 403" (Invoke-Api POST "/api/live-sessions/$SID/feedbacks" $T_LB @{ rating = 5; comment = "x" }) 403
Test-Status "L26" "Host gives feedback -> 403" (Invoke-Api POST "/api/live-sessions/$SID/feedbacks" $T_INSTR @{ rating = 5; comment = "x" }) 403
$r = Invoke-Api GET "/api/live-sessions/$SID/history" $T_LC
Test-True "L27" "Learner history shows only their room" ($r.Status -eq 200 -and @($r.Json.data.rooms).Count -eq 1) "status $($r.Status) rooms=$(@($r.Json.data.rooms).Count)"
$r = Invoke-Api GET "/api/live-sessions/$SID/history" $T_INSTR
Test-True "L28" "Host history shows both rooms" ($r.Status -eq 200 -and @($r.Json.data.rooms).Count -eq 2) "status $($r.Status) rooms=$(@($r.Json.data.rooms).Count)"
Test-Status "L29" "Whiteboard save again (idempotent)" (Invoke-Api POST "/api/live-sessions/$SID/whiteboard/save" $T_INSTR) 200

# ---------- 4. auth & input edge cases ----------
Write-Host "`n== 4. Edge cases ==" -ForegroundColor Cyan
Test-Status "E01" "No token -> 401" (Invoke-Api GET "/api/users/me" $null) 401
Test-Status "E02" "Tampered token -> 401" (Invoke-Api GET "/api/users/me" ($T_LC.Substring(0, $T_LC.Length - 4) + "AAAA")) 401
Test-Status "E03" "Bad UUID in path -> 400" (Invoke-Api GET "/api/courses/not-a-uuid" $T_LC) 400
Test-Status "E04" "Malformed JSON body -> 400" (Invoke-Api POST "/api/courses" $T_INSTR '{"title": "broken",') 400
Test-Status "E05" "Register as ADMIN -> 400" (Invoke-Api POST "/api/auth/register" $null @{ fullName = "X"; email = "rt-admin-$Run@test.local"; password = "Password123"; role = "ADMIN" }) 400 "VALIDATION_ERROR"
Test-Status "E06" "Register short password -> 400" (Invoke-Api POST "/api/auth/register" $null @{ fullName = "X"; email = "rt-short-$Run@test.local"; password = "short" }) 400 "VALIDATION_ERROR"
Test-Status "E07" "Learner on admin user list -> 403" (Invoke-Api GET "/api/users" $T_LC) 403
Test-Status "E08" "Sort by a hidden field -> 400" (Invoke-Api GET "/api/users?sort=passwordHash,asc" $T_ADMIN) 400 "INVALID_SORT_FIELD"
Test-Status "E09" "Unknown path -> 404" (Invoke-Api GET "/api/does-not-exist" $T_LC) 404
Test-Status "E10" "Wrong method -> 405" (Invoke-Api PATCH "/api/auth/login" $null @{}) 405
$r = Invoke-Api GET "/api/users/$($LearnerC.Id)" $T_ADMIN
Test-True "E11" "User detail has no passwordHash" ($r.Status -eq 200 -and -not ($r.Json.data.PSObject.Properties.Name -contains "passwordHash")) "status $($r.Status)"
Test-Status "E12" "Create course with blank title -> 400" (New-Course $T_INSTR " " @()) 400 "VALIDATION_ERROR"
Test-Status "E13" "Learner creates a course -> 403" (New-Course $T_LC "RT nope $Run" @()) 403

# ---------- summary ----------
$failed = @($script:Results | Where-Object { $_.Result -eq "FAIL" })
Write-Host ("`n== {0} passed, {1} failed, {2} total ==" -f ($script:Results.Count - $failed.Count), $failed.Count, $script:Results.Count) -ForegroundColor Cyan
if ($failed.Count -gt 0) { $failed | Format-Table Id, Test, Detail -AutoSize -Wrap }
$out = Join-Path $PSScriptRoot "backend-regression-results.csv"
$script:Results | Export-Csv -NoTypeInformation -Encoding UTF8 $out
Write-Host "Results saved to $out"
