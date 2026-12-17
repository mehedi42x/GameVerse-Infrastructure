/**
 * @name File open with non-literal path (review)
 * @kind problem
 * @problem.severity warning
 * @id gv/cpp/untrusted-path
 */
import cpp
from FunctionCall c
where c.getTarget().getName() in ["fopen", "open"]
  and not c.getArgument(0) instanceof StringLiteral
select c, "Validate/canonicalize this path; developer code must stay sandboxed."
