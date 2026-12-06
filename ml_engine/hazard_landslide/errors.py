class LandslidePipelineError(Exception):
    pass

class InvalidInputError(LandslidePipelineError):
    pass

class DataNotAvailableError(LandslidePipelineError):
    pass
