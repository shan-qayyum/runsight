# The breakpoint the test puts on line 5 is never reached (the condition is false at run time),
# so the program ends without pausing.
import sys
if len(sys.argv) > 99:
    print("never")
print("done")
