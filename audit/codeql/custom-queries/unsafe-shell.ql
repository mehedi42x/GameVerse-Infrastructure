/**
 * @name Shell execution in engine code
 * @kind problem
 * @problem.severity error
 * @id gv/cpp/unsafe-shell
 */
import cpp
from FunctionCall c
where c.getTarget().getName() in ["system", "popen"]
select c, "Shell execution is forbidden in GameVerse engine/SDK code."
