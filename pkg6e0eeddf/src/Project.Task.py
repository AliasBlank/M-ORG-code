"""
Python implementation of Project.Task#runWithAgent: the project's agent does a to-do from the project's
information and the task moves to Ready for review (or Blocked when the information is not enough).
"""

_log = c3.log()

_TASK_PROMPT = """Complete this to-do for the project now.

Task: {title}
Details: {details}
Priority: {priority} (1 = most urgent){due}
{feedback}
You can only produce written deliverables from the project information above: drafts (emails, messages, \
announcements), summaries, status updates, agendas, plans, checklists, and comparisons. You cannot send, post, \
schedule, or change anything outside this app, so write the deliverable ready for the user to use.

Reply in exactly this format:
Line 1: "STATUS: DONE" when you completed the deliverable, or "STATUS: BLOCKED: <one sentence saying what \
information or decision is missing>" when the project information is not enough.
Then a blank line, then the deliverable in Markdown. When blocked, add anything useful you could prepare."""


def _parse(answer):
    """Splits the agent's reply into (done, blockedReason, output)."""
    first, _, rest = answer.strip().partition("\n")
    marker = first.strip().strip("*").strip()
    upper = marker.upper()
    if upper.startswith("STATUS: BLOCKED") or upper.startswith("STATUS:BLOCKED"):
        reason = marker.split(":", 2)[2].strip() if marker.count(":") >= 2 else ""
        return False, reason or "The project information was not enough to finish this task.", rest.strip()
    if upper.startswith("STATUS: DONE") or upper.startswith("STATUS:DONE"):
        return True, None, rest.strip()
    # No status line: treat the whole reply as the deliverable.
    return True, None, answer.strip()


def runWithAgent(this):
    Status = c3.Project.Task.Status
    task = this.get("this")
    if task is None:
        raise ValueError("That task no longer exists.")
    allowed = (Status.AGENT_TODO, Status.BLOCKED, Status.READY_FOR_REVIEW)
    if task.status not in allowed:
        raise ValueError("Move the task to To do (agent) before sending it to the agent.")

    project = c3.Project.make({"id": task.project.id})
    feedback = ""
    if task.reviewFeedback:
        feedback = "\nThe user reviewed your previous attempt and asked for these changes: {}\n".format(task.reviewFeedback)
        if task.agentOutput:
            feedback += "\nYour previous attempt:\n" + task.agentOutput[:6000] + "\n"
    prompt = _TASK_PROMPT.format(
        title=task.name or "Untitled task",
        details=task.details or "(no details)",
        priority=task.priority,
        due=", due {}".format(str(task.dueDate)[:10]) if task.dueDate else "",
        feedback=feedback,
    )
    answer = c3.Project.completeChat(
        [{"role": "system", "content": project.agentContext()}, {"role": "user", "content": prompt}], 3000
    )
    done, reason, output = _parse(answer)
    update = {
        "id": task.id,
        "status": Status.READY_FOR_REVIEW if done else Status.BLOCKED,
        "agentOutput": output or None,
        "agentRanAt": c3.DateTime.now(),
        "blockedReason": None if done else reason,
    }
    c3.Project.Task.make(update).merge(mergeInclude="status, agentOutput, agentRanAt, blockedReason")
    _log.info("Agent {} task {}", "finished" if done else "was blocked on", task.id)
    return c3.Project.Task.make({"id": task.id}).get("this")
