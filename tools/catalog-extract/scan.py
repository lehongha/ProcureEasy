import re
CODE = re.compile(r'^\d{9,12}(-\d+)?$')   # supplier item numbers, e.g. 010101016-1, 140021414
